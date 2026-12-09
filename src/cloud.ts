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
  let res = await c.from("places").select("*, place_evidence(*)").eq("status", "approved");
  if (res.error) res = await c.from("places").select("*").eq("status", "approved"); // sin migración 002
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
  const { data, error } = await c.from("places").select("*").eq("status", status).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminPlace[];
}

/** Todos los locales (pendientes, aprobados y rechazados): para calcular caducidades y posibles duplicados. */
export async function adminPlaces(): Promise<AdminPlace[]> {
  const c = await client();
  const { data, error } = await c.from("places").select("*").order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminPlace[];
}

export async function adminUpdate(id: string, patch: Partial<Pick<AdminPlace, "status" | "verified" | "verification_note" | "needs_review" | "level" | "name" | "city" | "address" | "cuisine" | "notes">>) {
  const c = await client();
  const { data, error } = await c.from("places").update(patch).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("No se pudo modificar (¿ejecutaste el SQL de administración?)");
}

export async function adminDelete(id: string) {
  const c = await client();
  const { data, error } = await c.from("places").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("No se pudo borrar (¿ejecutaste el SQL de administración?)");
}

// ---- Evidencia, reportes y registro (migración 002) ----
export interface AdminReport {
  id: string; created_at: string; reporter_id: string; place_id: string; reason: ReportReason; details: string;
  status: "open" | "reviewing" | "dismissed" | "accepted"; resolved_at: string | null; resolved_by: string | null; resolution_note: string | null;
  places?: { name: string; city: string } | null;
}
export type LogAction = "approve" | "reject" | "delete" | "set_level" | "verify" | "unverify" | "add_evidence" | "request_review" | "clear_review" | "report_accept" | "report_dismiss" | "report_reviewing" | "set_settings" | "other";
export interface LogEntry { id: number; created_at: string; admin_id: string; action: LogAction; place_id: string | null; place_name: string; report_id: string | null; reason: string; detail: Record<string, unknown> }
export const MIGRATION_002_MISSING = "MIGRATION_002_MISSING";

const missing = (e: { code?: string } | null) => e?.code === "42P01" || e?.code === "PGRST205";

/** Toda la evidencia (también la de locales pendientes), más reciente primero. */
export async function adminEvidence(): Promise<EvidenceRecord[]> {
  const c = await client();
  const { data, error } = await c.from("place_evidence").select("*").order("checked_at", { ascending: false });
  if (missing(error)) throw new Error(MIGRATION_002_MISSING);
  if (error) throw new Error(error.message);
  return ((data ?? []) as EvidenceRow[]).map(evidenceFromRow);
}

export async function adminAddEvidence(placeId: string, rec: EvidenceRecord) {
  const errs = validateEvidence(rec, new Date());
  if (errs.length) throw new Error("INVALID_EVIDENCE:" + errs.join(","));
  const c = await client();
  const { error } = await c.from("place_evidence").insert({
    place_id: placeId, basis: rec.basis, source: rec.source, checked_at: rec.checkedAt,
    url: rec.url || null, features: normalizeFeatures(rec.features), observations: rec.observations?.trim() || null,
  });
  if (missing(error)) throw new Error(MIGRATION_002_MISSING);
  if (error) throw new Error(error.message);
}

export async function adminReports(): Promise<AdminReport[]> {
  const c = await client();
  const { data, error } = await c.from("place_reports").select("*, places(name, city)").order("created_at", { ascending: false });
  if (missing(error)) throw new Error(MIGRATION_002_MISSING);
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminReport[];
}

export async function adminResolveReport(id: string, status: AdminReport["status"], note: string) {
  const c = await client();
  const { data, error } = await c.from("place_reports").update({ status, resolution_note: note.trim() || null }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("No se pudo modificar el reporte");
}

export async function adminLogList(limit = 100): Promise<LogEntry[]> {
  const c = await client();
  const { data, error } = await c.from("moderation_log").select("*").order("created_at", { ascending: false }).limit(limit);
  if (missing(error)) throw new Error(MIGRATION_002_MISSING);
  if (error) throw new Error(error.message);
  return (data ?? []) as LogEntry[];
}

export const LOG_FAILED = "LOG_FAILED";
/** Ejecuta una decisión y la anota en el registro (quién lo hace lo pone la base de datos: admin_id = auth.uid()).
 *  El motivo es obligatorio. Si la acción se hizo pero no pudo anotarse, lanza LOG_FAILED para que se vea. */
export async function adminAct<T>(entry: { action: LogAction; reason: string; placeId?: string; placeName?: string; reportId?: string; detail?: Record<string, unknown> }, op: () => Promise<T>): Promise<T> {
  if (entry.reason.trim().length < 3) throw new Error("REASON_REQUIRED");
  const out = await op();
  const c = await client();
  const { error } = await c.from("moderation_log").insert({
    action: entry.action, reason: entry.reason.trim(), place_id: entry.placeId ?? null, place_name: entry.placeName ?? "",
    report_id: entry.reportId ?? null, detail: entry.detail ?? {},
  });
  if (error) throw new Error(`${LOG_FAILED}:${error.message}`);
  return out;
}

export async function adminSaveSettings(s: Settings) {
  const c = await client();
  const { data, error } = await c.from("app_settings").update({ review_days: s.reviewDays, warn_days: s.warnDays, updated_at: new Date().toISOString() }).eq("id", true).select("id");
  if (missing(error)) throw new Error(MIGRATION_002_MISSING);
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("No se pudo guardar el periodo de revisión");
}
