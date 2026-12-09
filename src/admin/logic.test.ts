import { describe, expect, it } from "vitest";
import { duplicatePairs, openReports, reviewQueues } from "./logic";
import type { AdminPlace, AdminReport } from "../cloud";
import { emptyFeatures, type EvidenceRecord } from "../verification";

const NOW = new Date("2026-06-01T12:00:00Z");
let n = 0;
const place = (o: Partial<AdminPlace> = {}): AdminPlace => ({
  id: `p${++n}`, created_at: "2026-01-01T00:00:00Z", name: "Local", city: "Barcelona", address: "Carrer Major 1", cuisine: "", lat: 41.38, lng: 2.17,
  level: 1, notes: "", source_url: null, status: "approved", verified: false, ...o,
});
const check = (placeId: string, checkedAt: string, basis: EvidenceRecord["basis"] = "safebite_checked"): EvidenceRecord =>
  ({ placeId, basis, source: "visit", checkedAt, observations: "Visita y carta revisada", features: { ...emptyFeatures(), separateArea: "yes", separateUtensils: "yes", dedicatedFryer: "no" } });

describe("colas de verificación del panel", () => {
  it("separa pendientes, vigentes, por revisar y caducadas", () => {
    const fresh = place({ verified: true }), due = place({ verified: true }), old = place({ verified: true }), none = place();
    const ev = [check(fresh.id, "2026-05-01"), check(due.id, "2025-12-20"), check(old.id, "2025-01-01")];
    const q = reviewQueues([fresh, due, old, none], ev, NOW, { reviewDays: 180, warnDays: 30 });
    expect(q.verified.map(r => r.place.id)).toEqual([fresh.id]);
    expect(q.due.map(r => r.place.id)).toEqual([due.id]);
    expect(q.expired.map(r => r.place.id)).toEqual([old.id]);
    expect(q.pending.map(r => r.place.id)).toEqual([none.id]);
  });
  it("la declaración del local no verifica; sin la marca verified tampoco cuenta una comprobación", () => {
    const a = place({ verified: true }), b = place({ verified: false });
    const q = reviewQueues([a, b], [check(a.id, "2026-05-20", "venue_declared"), check(b.id, "2026-05-20")], NOW, {});
    expect(q.pending.map(r => r.place.id).sort()).toEqual([a.id, b.id].sort());
    expect(q.verified).toHaveLength(0);
  });
  it("needs_review lo marca un moderador y pasa a «por revisar»", () => {
    const p = place({ verified: true, needs_review: true });
    expect(reviewQueues([p], [check(p.id, "2026-05-20")], NOW, {}).due).toHaveLength(1);
  });
  it("una comprobación parcial no verifica ni cuenta como vigente en el panel", () => {
    const p = place({ verified: true });
    const partial: EvidenceRecord = { placeId: p.id, basis: "safebite_checked", source: "visit", checkedAt: "2026-05-20", observations: "Solo vi la cocina", features: { ...emptyFeatures(), separateArea: "yes" } };
    const q = reviewQueues([p], [partial], NOW, {});
    expect(q.verified).toHaveLength(0);
    expect(q.pending).toHaveLength(1);
  });
  it("una verificación que caduca en ≤30 días sigue vigente pero aparece en «por revisar»", () => {
    const p = place({ verified: true });
    const q = reviewQueues([p], [check(p.id, "2025-12-20")], NOW, { reviewDays: 180, warnDays: 30 });
    expect(q.due).toHaveLength(1);
    expect(q.due[0].state.status).toBe("verified");
    expect(q.verified).toHaveLength(0);
  });
  it("no mira locales pendientes ni rechazados", () => {
    const q = reviewQueues([place({ status: "pending" }), place({ status: "rejected" })], [], NOW, {});
    expect(Object.values(q).flat()).toHaveLength(0);
  });
  it("los locales con verificación antigua (001, fecha y nota) cuentan como una comprobación sin detalle", () => {
    const p = place({ verified: true, verified_at: "2026-05-10T00:00:00Z", verification_note: "Web oficial y carta revisadas" });
    expect(reviewQueues([p], [], NOW, {}).verified).toHaveLength(1);
  });
});

describe("posibles duplicados en el panel", () => {
  it("una propuesta con el mismo nombre y dirección que un local aprobado aparece como duplicado probable", () => {
    const a = place({ name: "La Cosa Nostra", address: "Carrer Major 3" }), b = place({ name: "La Cosa Nostra", address: "Carrer Major 3", status: "pending", lat: 41.38001 });
    expect(duplicatePairs([a, b])[0]?.result.verdict).toBe("same");
  });
  it("sucursales de una cadena en direcciones distintas no se emparejan", () => {
    const a = place({ name: "Bo de B", address: "Carrer Major 3" }), b = place({ name: "Bo de B", address: "Carrer Gran 90", lat: 41.3806 });
    expect(duplicatePairs([a, b])).toHaveLength(0);
  });
  it("sitios cercanos con nombres distintos no se emparejan", () => {
    expect(duplicatePairs([place({ name: "Sushi Zen" }), place({ name: "Pizzería Napoli", lat: 41.38002 })])).toHaveLength(0);
  });
  it("mismo place_id de Google: duplicado seguro aunque cambie el nombre", () => {
    const a = place({ name: "X", google_place_id: "ChIJabcdefghijk" }), b = place({ name: "Otro nombre", google_place_id: "ChIJabcdefghijk", lat: 41.4, status: "pending" });
    expect(duplicatePairs([a, b])[0].result.reason).toBe("place-id");
  });
  it("los rechazados se ignoran", () => {
    expect(duplicatePairs([place({ name: "La Cosa" }), place({ name: "La Cosa", status: "rejected" })])).toHaveLength(0);
  });
});

describe("incidencias", () => {
  it("solo las abiertas o en revisión cuentan como pendientes", () => {
    const r = (status: AdminReport["status"]) => ({ id: status, status } as AdminReport);
    expect(openReports([r("open"), r("reviewing"), r("dismissed"), r("accepted")]).map(x => x.id)).toEqual(["open", "reviewing"]);
  });
});
