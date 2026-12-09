// Lógica pura del panel de moderación (sin React ni red) para poder probarla.
import { verificationOf } from "../classification";
import { findDuplicatePairs, type MatchResult } from "../matching";
import { deriveVerification, type EvidenceRecord, type ReviewOptions, type ReviewState } from "../verification";
import type { AdminPlace, AdminReport } from "../cloud";

export interface ReviewRow { place: AdminPlace; state: ReviewState; last?: EvidenceRecord }

/** Misma regla que la app pública (cloud.toRestaurant): la evidencia solo cuenta si un moderador marcó el local como verificado. */
export function reviewOf(place: AdminPlace, evidence: EvidenceRecord[], now: Date, opts: ReviewOptions): ReviewRow {
  const own = evidence.filter(e => e.placeId === place.id);
  const v = verificationOf(place);
  const d = deriveVerification({ level: place.level, evidence: place.verified ? own : [], legacy: v ? { at: v.at, note: v.note } : undefined, needsReview: place.needs_review === true }, now, opts);
  const last = [...own].filter(e => e.basis === "safebite_checked").sort((a, b) => b.checkedAt.localeCompare(a.checkedAt))[0];
  return { place, state: d.state, last };
}

/** Locales aprobados clasificados por estado de verificación. */
export function reviewQueues(places: AdminPlace[], evidence: EvidenceRecord[], now: Date, opts: ReviewOptions) {
  const rows = places.filter(p => p.status === "approved").map(p => reviewOf(p, evidence, now, opts));
  const by = (s: ReviewState["status"]) => rows.filter(r => r.state.status === s);
  // «Por revisar» = un moderador la pidió (ya no es vigente) o está a punto de caducar (todavía vigente).
  const due = rows.filter(r => r.state.status === "review_due" || (r.state.status === "verified" && r.state.expiringSoon));
  return { expired: by("expired"), due, pending: by("pending"), verified: rows.filter(r => r.state.status === "verified" && !r.state.expiringSoon) };
}

export interface DuplicatePair { a: AdminPlace; b: AdminPlace; result: MatchResult }

/** Posibles duplicados entre locales no rechazados. Solo avisa: la fusión es siempre una decisión manual. */
export function duplicatePairs(places: AdminPlace[]): DuplicatePair[] {
  const refs = places.filter(p => p.status !== "rejected")
    .map(p => ({ place: p, id: p.id, googlePlaceId: p.google_place_id ?? undefined, name: p.name, address: [p.address, p.city].filter(Boolean).join(", "), lat: p.lat, lng: p.lng }));
  return findDuplicatePairs(refs)
    .map(x => ({ a: x.a.place, b: x.b.place, result: x.result }))
    .sort((x, y) => Number(y.result.verdict === "same") - Number(x.result.verdict === "same") || x.result.distance - y.result.distance);
}

export const openReports = (reports: AdminReport[]) => reports.filter(r => r.status === "open" || r.status === "reviewing");

/** Motivos que, si se aceptan, sugieren revisar de nuevo la verificación (la decisión final sigue siendo del moderador). */
export const SUGGEST_REVIEW = new Set(["cross_contact", "adverse", "protocol_changed", "menu_changed"]);
