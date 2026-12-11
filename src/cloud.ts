import type { SupabaseClient, User } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";
import { verificationOf } from "./classification";
import { DEFAULT_REVIEW_DAYS, DEFAULT_WARN_DAYS, deriveVerification, normalizeFeatures, validateEvidence, type EvidenceRecord, type ReviewOptions } from "./verification";
import { validateReport, type ReportReason } from "./reports";
import type { Restaurant, SafetyLevel, SourceKind } from "./types";

export const cloudEnabled = Boolean(SUPABASE_URL && SUPABASE_KEY);

// Se carga bajo demanda: si las cuentas están apagadas, esta librería ni se descarga.
let clientPromise: Promise<SupabaseClient> | null = null;
function client(): Promise<SupabaseClient> {
  clientPromise ??= import("@supabase/supabase-js").then(m => m.createClient(SUPABASE_URL, SUPABASE_KEY));
  return clientPromise;
}

/** Columnas públicas (migración 003 retira el permiso sobre user_id y created_by: nunca se pide `*`). */
export const PLACE_COLS = "id, created_at, name, city, address, cuisine, lat, lng, level, notes, source_url, status, verified, verified_at, verification_note, origin, legacy_verified, google_place_id, needs_review";
export const EVIDENCE_COLS = "id, place_id, created_at, basis, source, checked_at, url, features, observations";

interface PlaceRow {
  id: string;
  name: string;
  city: string;
  address: string;
  cuisine: string;
  lat: number;
  lng: number;
  level: number;
  notes: string;
  source_url: string | null;
  verified: boolean;
  // Columnas de la migración supabase/migrations/001_classification_model.sql (pueden no existir aún)
  verified_at?: string | null;
  verification_note?: string | null;
  origin?: "community" | "venue";
}

/** Fila de place_evidence (migración 002). */
export interface EvidenceRow {
  id: string; place_id: string; created_at: string; basis: string; source: string; checked_at: string;
  url: string | null; features: unknown; observations: string | null;
}
export const evidenceFromRow = (e: EvidenceRow): EvidenceRecord => ({
  id: e.id, placeId: e.place_id, createdAt: e.created_at,
  basis: e.basis as EvidenceRecord["basis"], source: e.source as EvidenceRecord["source"],
  checkedAt: e.checked_at.slice(0, 10), url: e.url ?? undefined,
  features: normalizeFeatures(e.features), observations: e.observations ?? undefined,
});

export type PlaceRowWithEvidence = PlaceRow & { place_evidence?: EvidenceRow[] | null; google_place_id?: string | null; needs_review?: boolean | null };

/** Convierte una fila en un local. Una verificación VIGENTE exige: verified = true (decisión de un moderador) + una comprobación de SafeBite
 *  (o, en datos antiguos, fecha y nota) dentro del periodo de revisión. La declaración del local nunca verifica. Nada se infiere de Google. */
export function toRestaurant(r: PlaceRowWithEvidence, now: Date, opts: ReviewOptions = {}): Restaurant {
  const evidence = (r.place_evidence ?? []).map(evidenceFromRow);
  const d = deriveVerification(
    { level: r.level, evidence: r.verified ? evidence : [], legacy: verificationOf(r) ? { at: verificationOf(r)!.at, note: verificationOf(r)!.note } : undefined, needsReview: r.needs_review === true },
    now, opts,
  );
  const base: SourceKind = r.origin === "venue" ? "venue" : "community";
  return {
    id: `cloud-${r.id}`,
    name: r.name, city: r.city, address: r.address, lat: r.lat, lng: r.lng, cuisine: r.cuisine,
    level: r.level as SafetyLevel,
    // Aprobado por moderación NO es verificado.
    sources: d.verification ? [base, "safebite"] : [base],
    verification: d.verification,
    expired: d.expired,
    inReview: d.inReview,
    evidence,
    review: d.state,
    googlePlaceId: r.google_place_id ?? undefined,
    notes: r.notes,
    sourceUrl: r.source_url ?? undefined,
  };
}

export interface Settings { reviewDays: number; warnDays: number }
export const DEFAULT_SETTINGS: Settings = { reviewDays: DEFAULT_REVIEW_DAYS, warnDays: DEFAULT_WARN_DAYS };

/** Periodo de revisión configurable (tabla app_settings, migración 002). Si no existe o falla, se usan los valores por defecto. */
export async function fetchSettings(): Promise<Settings> {
  try {
    const c = await client();
    const { data, error } = await c.from("app_settings").select("review_days, warn_days").maybeSingle();
    if (error || !data) return DEFAULT_SETTINGS;
    return { reviewDays: data.review_days ?? DEFAULT_REVIEW_DAYS, warnDays: data.warn_days ?? DEFAULT_WARN_DAYS };
  } catch { return DEFAULT_SETTINGS; }
}

/** Locales aprobados por SafeBite (los pendientes no se ven). Si la migración 002 no está aplicada, se leen sin evidencia. */
export async function fetchApproved(now: Date = new Date()): Promise<Restaurant[]> {
  const c = await client();
  const settings = await fetchSettings();
  let res = await c.from("places").select(`${PLACE_COLS}, place_evidence(${EVIDENCE_COLS})`).eq("status", "approved");
  if (res.error) res = await c.from("places").select("*").eq("status", "approved"); // base sin migraciones 001/002
  if (res.error) throw new Error(res.error.message);
  return ((res.data ?? []) as PlaceRowWithEvidence[]).map(r => toRestaurant(r, now, settings));
}

export const LEVEL0_UNSUPPORTED = "LEVEL0_UNSUPPORTED";

export const DUPLICATE_PLACE = "DUPLICATE_PLACE";

export async function submitPlace(p: Pick<Restaurant, "name" | "city" | "address" | "cuisine" | "lat" | "lng" | "level" | "notes" | "sourceUrl" | "googlePlaceId">) {
  const c = await client();
  const row: Record<string, unknown> = {
    name: p.name, city: p.city, address: p.address, cuisine: p.cuisine,
    lat: p.lat, lng: p.lng, level: p.level, notes: p.notes, source_url: p.sourceUrl ?? null,
  };
  let { error } = await c.from("places").insert(p.googlePlaceId ? { ...row, google_place_id: p.googlePlaceId } : row);
  // Columna inexistente (migración 002 sin aplicar): se envía igual, sin el identificador.
  if (error && p.googlePlaceId && (error.code === "PGRST204" || error.code === "42703")) ({ error } = await c.from("places").insert(row));
  // 23505 = ya existe un local con ese place_id de Google.
  if (error?.code === "23505") throw new Error(DUPLICATE_PLACE);
  // 23514 = restricción CHECK: la base de datos aún no admite "sin información" (nivel 0) → falta aplicar la migración.
  if (error) throw new Error(error.code === "23514" && p.level === 0 ? LEVEL0_UNSUPPORTED : error.message);
}

// ---- Reportes de problemas (cola privada: solo la administradora los lee) ----
export type ReportFailure = "invalid" | "daily_limit" | "place_limit" | "open_limit" | "unavailable";
export class ReportFailed extends Error {
  code: ReportFailure;
  constructor(code: ReportFailure, detail?: string) { super(detail ?? code); this.code = code; }
}

/** Envía un reporte. Los límites los aplica la base de datos (trigger); aquí solo se traducen sus errores. `placeId` es el id de la interfaz («cloud-…»). */
export async function submitReport(placeId: string, reason: ReportReason, details: string) {
  if (validateReport({ reason, details }).length) throw new ReportFailed("invalid");
  const c = await client();
  const { error } = await c.from("place_reports").insert({ place_id: placeId.replace(/^cloud-/, ""), reason, details: details.trim() });
  if (!error) return;
  const m = /report_limit:(daily|place|open)/.exec(error.message);
  if (m) throw new ReportFailed(`${m[1]}_limit` as ReportFailure);
  if (error.code === "42P01" || error.code === "PGRST205") throw new ReportFailed("unavailable"); // sin migración 002
  throw new ReportFailed("invalid", error.message);
}

export async function signIn(email: string) {
  const c = await client();
  const request = c.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: location.origin + location.pathname },
  });
  // Si no hay respuesta en 25 s, mejor un error claro que dejar la pantalla colgada.
  const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout (25 s)")), 25_000));
  const { error } = await Promise.race([request, timeout]);
  if (error) throw new Error(error.message);
}

/** ¿Qué formas de entrar están activadas en Supabase? (así el botón de Google solo sale si funciona) */
export async function providers(): Promise<{ google: boolean }> {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    const d = (await res.json()) as { external?: { google?: boolean } };
    return { google: Boolean(d.external?.google) };
  } catch {
    return { google: false };
  }
}

export async function signInGoogle() {
  const c = await client();
  const { error } = await c.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: location.origin + location.pathname },
  });
  if (error) throw new Error(error.message);
}

export async function signOut() {
  const c = await client();
  await c.auth.signOut();
}

/** Avisa al entrar, al salir y al volver del enlace del email. */
export async function watchUser(cb: (u: User | null) => void): Promise<() => void> {
  const c = await client();
  const { data } = await c.auth.getSession();
  cb(data.session?.user ?? null);
  const sub = c.auth.onAuthStateChange((_e, session) => cb(session?.user ?? null));
  return () => sub.data.subscription.unsubscribe();
}

// ---- Moderación (solo funciona para la persona administradora; la base de datos lo comprueba con RLS) ----
export interface AdminPlace {
  id: string; created_at: string; name: string; city: string; address: string; cuisine: string;
  lat: number; lng: number; level: number; notes: string; source_url: string | null;
  status: "pending" | "approved" | "rejected"; verified: boolean;
  verified_at?: string | null; verification_note?: string | null; origin?: "community" | "venue";
  google_place_id?: string | null; needs_review?: boolean; // migración 002
}

export async function isAdmin(): Promise<boolean> {
  try {
    const c = await client();
    const { data, error } = await c.rpc("is_admin");
    return !error && data === true;
  } catch { return false; }
}

export async function adminList(status: AdminPlace["status"]): Promise<AdminPlace[]> {
  const c = await client();
  const { data, error } = await c.from("places").select(PLACE_COLS).eq("status", status).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminPlace[];
}

/** Todos los locales (pendientes, aprobados y rechazados): para calcular caducidades y posibles duplicados. */
export async function adminPlaces(): Promise<AdminPlace[]> {
  const c = await client();
  const { data, error } = await c.from("places").select(PLACE_COLS).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminPlace[];
}

// ---- Evidencia, reportes y registro (migración 002) ----
export interface AdminReport {
  id: string; created_at: string; place_id: string; reason: ReportReason; details: string;
  status: "open" | "reviewing" | "dismissed" | "accepted"; resolved_at: string | null; resolution_note: string | null;
  places?: { name: string; city: string } | null;
}
export type LogAction = "approve" | "reject" | "delete" | "set_level" | "verify" | "unverify" | "add_evidence" | "request_review" | "clear_review" | "report_accept" | "report_dismiss" | "report_reviewing" | "set_settings" | "set_limits" | "other";
export interface LogEntry { id: number; created_at: string; action: LogAction; place_id: string | null; place_name: string; report_id: string | null; reason: string; detail: Record<string, unknown> }
export const MIGRATION_002_MISSING = "MIGRATION_002_MISSING";
export const MIGRATION_003_MISSING = "MIGRATION_003_MISSING";

const missing = (e: { code?: string } | null) => e?.code === "42P01" || e?.code === "PGRST205";

/** Toda la evidencia (también la de locales pendientes), más reciente primero. */
export async function adminEvidence(): Promise<EvidenceRecord[]> {
  const c = await client();
  const { data, error } = await c.from("place_evidence").select(EVIDENCE_COLS).order("checked_at", { ascending: false });
  if (missing(error)) throw new Error(MIGRATION_002_MISSING);
  if (error) throw new Error(error.message);
  return ((data ?? []) as EvidenceRow[]).map(evidenceFromRow);
}

export async function adminReports(): Promise<AdminReport[]> {
  const c = await client();
  const { data, error } = await c.from("place_reports").select("id, created_at, place_id, reason, details, status, resolved_at, resolution_note, places(name, city)").order("created_at", { ascending: false });
  if (missing(error)) throw new Error(MIGRATION_002_MISSING);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as AdminReport[];
}

export async function adminLogList(limit = 100): Promise<LogEntry[]> {
  const c = await client();
  const { data, error } = await c.from("moderation_log").select("id, created_at, action, place_id, place_name, report_id, reason, detail").order("created_at", { ascending: false }).limit(limit);
  if (missing(error)) throw new Error(MIGRATION_002_MISSING);
  if (error) throw new Error(error.message);
  return (data ?? []) as LogEntry[];
}

// ---- Decisiones de moderación: todas pasan por RPC que cambian los datos Y los anotan en el registro en UNA transacción (migración 003) ----
const noFn = (e: { code?: string } | null) => e?.code === "PGRST202" || e?.code === "42883";
async function rpc(fn: string, args: Record<string, unknown>) {
  const c = await client();
  const { error } = await c.rpc(fn, args);
  if (noFn(error)) throw new Error(MIGRATION_003_MISSING);
  if (error) throw new Error(error.message);
}
const needReason = (reason: string) => { if (reason.trim().length < 3) throw new Error("REASON_REQUIRED"); return reason.trim(); };

export type ModerateAction = "approve" | "reject" | "set_level" | "unverify" | "request_review" | "clear_review" | "delete";
export async function adminModerate(placeId: string, action: ModerateAction, reason: string, level?: number) {
  await rpc("admin_moderate_place", { p_place: placeId, p_action: action, p_reason: needReason(reason), p_level: level ?? null });
}

/** Guarda una comprobación. `verify` solo se acepta si la evidencia es suficiente y coherente (lo comprueba también la base de datos). */
export async function adminRecordEvidence(placeId: string, rec: EvidenceRecord, verify: boolean, reason: string) {
  const errs = validateEvidence(rec, new Date());
  if (errs.length) throw new Error("INVALID_EVIDENCE:" + errs.join(","));
  await rpc("admin_record_evidence", {
    p_place: placeId, p_basis: rec.basis, p_source: rec.source, p_checked_at: rec.checkedAt, p_url: rec.url || null,
    p_features: normalizeFeatures(rec.features), p_observations: rec.observations?.trim() || null, p_verify: verify, p_reason: needReason(reason),
  });
}

export async function adminResolveReport(id: string, status: "reviewing" | "dismissed" | "accepted", note: string, requestReview: boolean, reason: string) {
  await rpc("admin_resolve_report", { p_report: id, p_status: status, p_note: note.trim() || null, p_request_review: requestReview, p_reason: needReason(reason) });
}

export async function adminSaveSettings(s: Settings, reason: string) {
  await rpc("admin_save_settings", { p_review_days: s.reviewDays, p_warn_days: s.warnDays, p_reason: needReason(reason) });
}

// ---- Consumo y costes (migración 003) ----
export type ApiOp = "search" | "details" | "photo" | "autocomplete";
export interface UsageRow { day: string; op: ApiOp; sku: string; calls: number; blocked: number; errors: number }
export interface LimitRow { op: ApiOp; daily_limit: number; monthly_limit: number; enabled: boolean }

export async function adminUsage(days = 62): Promise<UsageRow[]> {
  const c = await client();
  const { data, error } = await c.rpc("admin_usage_report", { p_days: days });
  if (noFn(error)) throw new Error(MIGRATION_003_MISSING);
  if (error) throw new Error(error.message);
  return (data ?? []) as UsageRow[];
}
export async function adminLimits(): Promise<LimitRow[]> {
  const c = await client();
  const { data, error } = await c.rpc("admin_get_limits");
  if (noFn(error)) throw new Error(MIGRATION_003_MISSING);
  if (error) throw new Error(error.message);
  return (data ?? []) as LimitRow[];
}
export async function adminSetLimits(l: LimitRow, reason: string) {
  await rpc("admin_set_limits", { p_op: l.op, p_daily: l.daily_limit, p_monthly: l.monthly_limit, p_enabled: l.enabled, p_reason: needReason(reason) });
}
