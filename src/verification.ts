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
export interface ReviewState { status: ReviewStatus; checkedAt?: string; expiresAt?: string; daysLeft?: number }
export interface ReviewOptions { reviewDays?: number; warnDays?: number; needsReview?: boolean }

/** Última comprobación de SafeBite (la declaración del local nunca cuenta como comprobación). */
export function latestCheck(records: EvidenceRecord[]): EvidenceRecord | undefined {
  return records.filter(r => r.basis === "safebite_checked" && !Number.isNaN(parseDay(r.checkedAt)))
    .sort((a, b) => parseDay(b.checkedAt) - parseDay(a.checkedAt))[0];
}

/**
 * pending  = sin comprobación de SafeBite · verified = vigente · review_due = vigente pero toca revisar
 * (queda poco para caducar o un moderador la marcó) · expired = pasados los días de revisión.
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
  if (opts.needsReview || daysLeft <= warnDays) return { ...base, status: "review_due" };
  return { ...base, status: "verified" };
}

/** Para la clasificación: la verificación vigente (verified / review_due) o, si caducó, solo la fecha de la última. */
export function deriveVerification(
  input: { evidence: EvidenceRecord[]; legacy?: { at: string; note: string }; needsReview?: boolean },
  now: Date,
  opts: Omit<ReviewOptions, "needsReview"> = {},
): { verification?: Verification; expired?: { at: string }; state: ReviewState } {
  // Un registro antiguo con fecha y nota (migración 001) cuenta como UNA comprobación sin detalle (todo «desconocido»); no se inventa nada más.
  const records = [...input.evidence];
  if (input.legacy && !latestCheck(input.evidence)) {
    records.push({ basis: "safebite_checked", source: "other", checkedAt: input.legacy.at.slice(0, 10), observations: input.legacy.note, features: emptyFeatures() });
  }
  const state = reviewState(records, now, { ...opts, needsReview: input.needsReview });
  const last = latestCheck(records);
  if (!last || state.status === "pending") return { state };
  if (state.status === "expired") return { expired: { at: last.checkedAt }, state };
  return { verification: { at: last.checkedAt, note: (last.observations?.trim() || last.url || "").slice(0, 500), status: state.status }, state };
}
