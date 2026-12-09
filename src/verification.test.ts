import { describe, expect, it } from "vitest";
import { trustOf } from "./classification";
import { REPORT_LIMITS, checkLimits, validateReport, type ReportHistory } from "./reports";
import { deriveVerification, emptyFeatures, latestCheck, normalizeFeatures, reviewState, validateEvidence, type EvidenceRecord } from "./verification";

const NOW = new Date("2026-12-09T12:00:00Z");
const rec = (over: Partial<EvidenceRecord> = {}): EvidenceRecord => ({
  basis: "safebite_checked", source: "official_site", checkedAt: "2026-11-01", url: "https://ejemplo.invalid/carta", features: emptyFeatures(), ...over,
});
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString().slice(0, 10);

describe("cuestionario de evidencia", () => {
  it("cada característica admite sí / no / desconocido y lo demás es desconocido", () => {
    const f = normalizeFeatures({ exclusiveKitchen: "yes", separateArea: "no", dedicatedFryer: "maybe", separateUtensils: true, extra: "yes" });
    expect(f.exclusiveKitchen).toBe("yes");
    expect(f.separateArea).toBe("no");
    expect(f.dedicatedFryer).toBe("unknown");
    expect(f.separateUtensils).toBe("unknown");
    expect(f.staffTraining).toBe("unknown");
    expect(Object.keys(f)).toHaveLength(7);
  });
  it("una comprobación de SafeBite exige evidencia (web/documento u observación)", () => {
    expect(validateEvidence(rec(), NOW)).toEqual([]);
    expect(validateEvidence(rec({ url: undefined }), NOW)).toContain("no_evidence");
    expect(validateEvidence(rec({ url: undefined, observations: "Llamada al local el mismo día" }), NOW)).toEqual([]);
  });
  it("rechaza fechas futuras o inválidas, URLs raras y textos largos", () => {
    expect(validateEvidence(rec({ checkedAt: "2027-06-01" }), NOW)).toContain("date_future");
    expect(validateEvidence(rec({ checkedAt: "ayer" }), NOW)).toContain("date");
    expect(validateEvidence(rec({ url: "javascript:alert(1)" }), NOW)).toContain("url");
    expect(validateEvidence(rec({ observations: "x".repeat(501) }), NOW)).toContain("observations_long");
  });
  it("la declaración del establecimiento no exige comprobación pero sí fecha y fuente", () => {
    expect(validateEvidence(rec({ basis: "venue_declared", url: undefined }), NOW)).toEqual([]);
  });
});

describe("estados de revisión (180 días)", () => {
  it("sin comprobación de SafeBite: pendiente de verificar (aunque el local haya declarado todo)", () => {
    const all = { ...emptyFeatures(), exclusiveKitchen: "yes" as const };
    expect(reviewState([], NOW).status).toBe("pending");
    expect(reviewState([rec({ basis: "venue_declared", features: all })], NOW).status).toBe("pending");
  });
  it("comprobación reciente: verificada", () => {
    const s = reviewState([rec({ checkedAt: daysAgo(10) })], NOW);
    expect(s.status).toBe("verified");
    expect(s.daysLeft).toBe(170);
  });
  it("quedan ≤30 días: pendiente de nueva revisión (sigue vigente)", () => {
    expect(reviewState([rec({ checkedAt: daysAgo(160) })], NOW).status).toBe("review_due");
  });
  it("pasados 180 días: caducada", () => {
    expect(reviewState([rec({ checkedAt: daysAgo(181) })], NOW).status).toBe("expired");
    expect(reviewState([rec({ checkedAt: daysAgo(180) })], NOW).status).not.toBe("expired");
  });
  it("el periodo es configurable", () => {
    expect(reviewState([rec({ checkedAt: daysAgo(100) })], NOW, { reviewDays: 90 }).status).toBe("expired");
    expect(reviewState([rec({ checkedAt: daysAgo(100) })], NOW, { reviewDays: 365 }).status).toBe("verified");
  });
  it("toma la comprobación más reciente y conserva el historial (no se borra nada)", () => {
    const old = rec({ id: "a", checkedAt: daysAgo(400) }), recent = rec({ id: "b", checkedAt: daysAgo(5) });
    const list = [old, recent];
    expect(latestCheck(list)?.id).toBe("b");
    expect(reviewState(list, NOW).status).toBe("verified");
    expect(list).toHaveLength(2);
  });
  it("un moderador puede marcar «revisar» una verificación vigente, pero no resucita una caducada", () => {
    expect(reviewState([rec({ checkedAt: daysAgo(10) })], NOW, { needsReview: true }).status).toBe("review_due");
    expect(reviewState([rec({ checkedAt: daysAgo(300) })], NOW, { needsReview: true }).status).toBe("expired");
  });
});

describe("derivación de la verificación para la clasificación", () => {
  it("vigente → verificación; caducada → solo historial (no verificación vigente)", () => {
    const fresh = deriveVerification({ evidence: [rec({ checkedAt: daysAgo(10), observations: "Carta revisada" })] }, NOW);
    expect(fresh.verification?.status).toBe("verified");
    expect(trustOf({ level: 2, sources: ["community", "safebite"], verification: fresh.verification })).toBe("verified");
    const old = deriveVerification({ evidence: [rec({ checkedAt: daysAgo(200) })] }, NOW);
    expect(old.verification).toBeUndefined();
    expect(old.expired?.at).toBe(daysAgo(200));
    expect(trustOf({ level: 2, sources: ["community"], verification: old.verification })).toBe("declared");
  });
  it("las características NO deciden nada: todo «sí» sin comprobación no verifica y todo «no» con comprobación sigue siendo solo «información comprobada»", () => {
    const yes = Object.fromEntries(Object.keys(emptyFeatures()).map(k => [k, "yes"])) as never;
    expect(deriveVerification({ evidence: [rec({ basis: "venue_declared", features: yes })] }, NOW).verification).toBeUndefined();
    const no = Object.fromEntries(Object.keys(emptyFeatures()).map(k => [k, "no"])) as never;
    const d = deriveVerification({ evidence: [rec({ checkedAt: daysAgo(3), features: no })] }, NOW);
    expect(d.verification?.status).toBe("verified");
  });
  it("registro antiguo con fecha y nota: una comprobación sin detalle (todo desconocido); sin fecha/nota no existe", () => {
    const d = deriveVerification({ evidence: [], legacy: { at: daysAgo(20), note: "Carta revisada en 2026" } }, NOW);
    expect(d.verification?.note).toBe("Carta revisada en 2026");
    expect(d.state.status).toBe("verified");
    expect(deriveVerification({ evidence: [] }, NOW).verification).toBeUndefined();
  });
  it("el registro antiguo caducado también caduca", () => {
    expect(deriveVerification({ evidence: [], legacy: { at: daysAgo(400), note: "nota antigua" } }, NOW).expired).toBeDefined();
  });
});

describe("reportes", () => {
  it("motivos válidos y texto opcional", () => {
    expect(validateReport({ reason: "cross_contact" })).toEqual([]);
    expect(validateReport({ reason: "closed", details: "Ya no abre los lunes" })).toEqual([]);
    expect(validateReport({ reason: "diagnóstico" })).toContain("reason");
  });
  it("rechaza enlaces (spam) y textos largos", () => {
    expect(validateReport({ reason: "other", details: "mira http://spam.invalid" })).toContain("details_link");
    expect(validateReport({ reason: "other", details: "visita www.spam.invalid" })).toContain("details_link");
    expect(validateReport({ reason: "other", details: "x".repeat(REPORT_LIMITS.maxDetails + 1) })).toContain("details_long");
  });
  const mk = (n: number, ref = "cloud:1", status: ReportHistory["status"] = "open", hoursAgo = 1): ReportHistory[] =>
    Array.from({ length: n }, (_, i) => ({ placeRef: `${ref}-${i}`, createdAt: new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString(), status }));
  it("límites: 5 al día, 1 por local y día, 20 abiertas", () => {
    expect(checkLimits([], "cloud:x", NOW)).toBeNull();
    expect(checkLimits(mk(5), "cloud:x", NOW)).toBe("daily_limit");
    expect(checkLimits([{ placeRef: "cloud:x", createdAt: NOW.toISOString(), status: "open" }], "cloud:x", NOW)).toBe("place_limit");
    expect(checkLimits(mk(20, "r", "open", 48), "cloud:x", NOW)).toBe("open_limit");
    expect(checkLimits(mk(20, "r", "dismissed", 48), "cloud:x", NOW)).toBeNull();
    expect(checkLimits(mk(4), "cloud:x", NOW)).toBeNull();
  });
  it("pasadas 24 h se puede volver a reportar el mismo local", () => {
    expect(checkLimits([{ placeRef: "cloud:x", createdAt: new Date(NOW.getTime() - 25 * 3_600_000).toISOString(), status: "dismissed" }], "cloud:x", NOW)).toBeNull();
  });
});
