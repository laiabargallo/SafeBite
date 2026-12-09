// Evidencia de verificación, estado de revisión y caducidad. Código puro.
//
// El cuestionario describe lo que consta del local: NUNCA calcula un nivel ni una "puntuación de seguridad".
// Cada comprobación distingue lo DECLARADO por el establecimiento de lo COMPROBADO por SafeBite.

import type { Verification } from "./classification";

export const DEFAULT_REVIEW_DAYS = 180;
/** Días antes de la caducidad en los que se pide una nueva revisión. */
export const DEFAULT_WARN_DAYS = 30;

export type Tri = "yes" | "no" | "unknown";
export const FEATURE_KEYS = ["exclusiveKitchen", "separateArea", "separateUtensils", "dedicatedFryer", "separateStorage", "staffTraining", "crossContactProtocol"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type Features = Record<FeatureKey, Tri>;

/** venue_declared = lo afirma el establecimiento · safebite_checked = lo ha comprobado SafeBite con una fuente. */
export type EvidenceBasis = "venue_declared" | "safebite_checked";
export const EVIDENCE_BASES: EvidenceBasis[] = ["venue_declared", "safebite_checked"];
export type EvidenceSource = "official_site" | "menu_document" | "phone_call" | "visit" | "certification" | "other";
export const EVIDENCE_SOURCES: EvidenceSource[] = ["official_site", "menu_document", "phone_call", "visit", "certification", "other"];

export interface EvidenceRecord {
  id?: string;
  placeId?: string;
  basis: EvidenceBasis;
  source: EvidenceSource;
  checkedAt: string; // fecha de la comprobación (AAAA-MM-DD)
  url?: string; // web oficial o documento de evidencia
  features: Features;
  observations?: string; // observaciones del moderador (públicas: no incluir datos personales)
  createdAt?: string;
  legacy?: boolean; // sintetizada desde la migración 001 (fecha y nota, sin detalle)
}

export const emptyFeatures = (): Features => Object.fromEntries(FEATURE_KEYS.map(k => [k, "unknown"])) as Features;

/** Cualquier valor que no sea exactamente sí/no se guarda como desconocido: nunca se asume un «sí». */
export function normalizeFeatures(x: unknown): Features {
  const out = emptyFeatures();
  if (x && typeof x === "object") for (const k of FEATURE_KEYS) {
    const v = (x as Record<string, unknown>)[k];
    if (v === "yes" || v === "no") out[k] = v;
  }
  return out;
}

const DAY = 86_400_000;
const parseDay = (s: string): number => { const t = Date.parse(s.length === 10 ? `${s}T00:00:00Z` : s); return t; };

export type EvidenceError = "basis" | "source" | "date" | "date_future" | "url" | "features" | "observations_long" | "no_evidence";
/** Errores de un registro de evidencia (vacío = válido). Una comprobación de SafeBite exige un documento/web O una observación de ≥10 caracteres. */
export function validateEvidence(rec: EvidenceRecord, now: Date): EvidenceError[] {
  const errs: EvidenceError[] = [];
  if (!EVIDENCE_BASES.includes(rec.basis)) errs.push("basis");
  if (!EVIDENCE_SOURCES.includes(rec.source)) errs.push("source");
  const t = parseDay(rec.checkedAt ?? "");
  if (Number.isNaN(t)) errs.push("date"); else if (t > now.getTime() + DAY) errs.push("date_future");
  if (rec.url && !/^https?:\/\/\S+$/i.test(rec.url)) errs.push("url");
  if (!rec.features || FEATURE_KEYS.some(k => !["yes", "no", "unknown"].includes(rec.features[k]))) errs.push("features");
  if ((rec.observations ?? "").length > 500) errs.push("observations_long");
  if (rec.basis === "safebite_checked" && !rec.url && (rec.observations ?? "").trim().length < 10) errs.push("no_evidence");
  return errs;
}

export type ReviewStatus = "pending" | "verified" | "review_due" | "expired";
export interface ReviewState { status: ReviewStatus; checkedAt?: string; expiresAt?: string; daysLeft?: number; expiringSoon?: boolean }
export interface ReviewOptions { reviewDays?: number; warnDays?: number; needsReview?: boolean }

/** Última comprobación de SafeBite (la declaración del local nunca cuenta como comprobación). */
export function latestCheck(records: EvidenceRecord[]): EvidenceRecord | undefined {
  return records.filter(r => r.basis === "safebite_checked" && !Number.isNaN(parseDay(r.checkedAt)))
    .sort((a, b) => parseDay(b.checkedAt) - parseDay(a.checkedAt))[0];
}

/**
 * pending  = sin comprobación de SafeBite · verified = vigente (con `expiringSoon` si queda poco para caducar, sigue vigente)
 * review_due = un MODERADOR pidió una nueva revisión: la verificación anterior queda como historial y NO se presenta como vigente
 * expired = pasados los días de revisión (también historial).
 * Una señal de Google NO entra aquí: solo un moderador puede marcar `needsReview`.
 */
export function reviewState(records: EvidenceRecord[], now: Date, opts: ReviewOptions = {}): ReviewState {
  const reviewDays = opts.reviewDays ?? DEFAULT_REVIEW_DAYS, warnDays = opts.warnDays ?? DEFAULT_WARN_DAYS;
  const last = latestCheck(records);
  if (!last) return { status: "pending" };
  // Se cuenta por días completos: el día 180 sigue vigente y caduca al empezar el 181.
  const start = parseDay(last.checkedAt);
  const daysLeft = reviewDays - Math.floor((now.getTime() - start) / DAY);
  const base = { checkedAt: last.checkedAt, expiresAt: new Date(start + reviewDays * DAY).toISOString().slice(0, 10), daysLeft };
  if (daysLeft < 0) return { ...base, status: "expired" };
  if (opts.needsReview) return { ...base, status: "review_due" };
  return { ...base, status: "verified", expiringSoon: daysLeft <= warnDays };
}

/** Para la clasificación: la verificación vigente (solo `verified`) o, si caducó o está pendiente de revisión, solo la fecha de la última (historial). */
export function deriveVerification(
  input: { evidence: EvidenceRecord[]; legacy?: { at: string; note: string }; needsReview?: boolean; level?: number },
  now: Date,
  opts: Omit<ReviewOptions, "needsReview"> = {},
): { verification?: Verification; expired?: { at: string }; inReview?: { at: string }; state: ReviewState } {
  // Un registro antiguo con fecha y nota (migración 001) cuenta como UNA comprobación sin detalle (todo «desconocido»); no se inventa nada más.
  const records = [...input.evidence];
  if (input.legacy && !latestCheck(input.evidence)) {
    records.push({ basis: "safebite_checked", source: "other", checkedAt: input.legacy.at.slice(0, 10), observations: input.legacy.note, features: emptyFeatures(), legacy: true });
  }
  // Solo cuentan las comprobaciones que respaldan lo que se presenta (suficientes y coherentes con el nivel declarado); las heredadas de la 001 se respetan.
  // Una comprobación parcial más reciente queda en el historial pero no sustituye a una completa anterior ni verifica por sí sola.
  const sound = records.filter(r => r.legacy || input.level == null || assessEvidence(r, input.level).length === 0);
  const last = latestCheck(sound);
  if (!last) return { state: { status: "pending", checkedAt: latestCheck(records)?.checkedAt } };
  const state = reviewState(sound, now, { ...opts, needsReview: input.needsReview });
  if (state.status === "pending") return { state };
  if (state.status === "expired") return { expired: { at: last.checkedAt }, state };
  if (state.status === "review_due") return { inReview: { at: last.checkedAt }, state };
  return { verification: { at: last.checkedAt, note: (last.observations?.trim() || last.url || "").slice(0, 500), status: "verified" }, state };
}

// ---------------------------------------------------------------- suficiencia y coherencia

export type EvidenceProblem = "not_checked" | "too_few" | "contradiction" | "level3_needs_exclusive" | "level2_needs_protocol";
export const MIN_ANSWERED_FEATURES = 3;
const SEPARATION: FeatureKey[] = ["separateArea", "separateUtensils", "dedicatedFryer", "separateStorage"];

/**
 * Problemas que impiden VERIFICAR con esta comprobación (vacío = puede verificar). Una comprobación parcial siempre se puede guardar:
 * solo queda en el historial y no verifica. Las reglas son deliberadamente simples y las repite la base de datos (admin_record_evidence).
 *  · debe ser una comprobación de SafeBite (no la declaración del local);
 *  · al menos 3 características contestadas (sí/no);
 *  · coherencia: cocina exclusiva «sí» no puede convivir con una separación «no»;
 *  · lo que se presenta debe estar respaldado: nivel 3 exige cocina exclusiva «sí»; nivel 2 exige protocolo «sí» o ≥2 separaciones «sí».
 */
export function assessEvidence(rec: Pick<EvidenceRecord, "basis" | "features">, level: number): EvidenceProblem[] {
  const out: EvidenceProblem[] = [];
  const f = rec.features;
  if (rec.basis !== "safebite_checked") out.push("not_checked");
  if (FEATURE_KEYS.filter(k => f[k] === "yes" || f[k] === "no").length < MIN_ANSWERED_FEATURES) out.push("too_few");
  if (f.exclusiveKitchen === "yes" && SEPARATION.some(k => f[k] === "no")) out.push("contradiction");
  if (level === 3 && f.exclusiveKitchen !== "yes") out.push("level3_needs_exclusive");
  if (level === 2 && !(f.crossContactProtocol === "yes" || SEPARATION.filter(k => f[k] === "yes").length >= 2)) out.push("level2_needs_protocol");
  return out;
}
