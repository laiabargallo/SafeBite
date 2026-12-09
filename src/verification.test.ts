import { describe, expect, it } from "vitest";
import { trustOf } from "./classification";
import { REPORT_LIMITS, checkLimits, validateReport, type ReportHistory } from "./reports";
import { assessEvidence, deriveVerification, emptyFeatures, latestCheck, normalizeFeatures, reviewState, validateEvidence, type EvidenceRecord, type Features } from "./verification";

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
  it("quedan ≤30 días: sigue VIGENTE y solo se avisa de que caduca pronto", () => {
    const s = reviewState([rec({ checkedAt: daysAgo(160) })], NOW);
    expect(s.status).toBe("verified");
    expect(s.expiringSoon).toBe(true);
    expect(reviewState([rec({ checkedAt: daysAgo(100) })], NOW).expiringSoon).toBe(false);
  });
  it("«pendiente de nueva revisión» solo la marca un moderador", () => {
    expect(reviewState([rec({ checkedAt: daysAgo(10) })], NOW, { needsReview: true }).status).toBe("review_due");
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

describe("pendiente de revisión: la verificación anterior es historial, no vigente", () => {
  const yes = (o: Partial<Features> = {}): Features => ({ ...emptyFeatures(), separateArea: "yes", separateUtensils: "yes", dedicatedFryer: "yes", ...o });
  const chk = (days: number, f = yes()) => rec({ checkedAt: daysAgo(days), features: f });
  it("needsReview: sin verificación vigente, con la fecha anterior conservada", () => {
    const d = deriveVerification({ evidence: [chk(10)], needsReview: true, level: 2 }, NOW);
    expect(d.verification).toBeUndefined();
    expect(d.inReview?.at).toBe(daysAgo(10));
    expect(d.state.status).toBe("review_due");
  });
  it("sin needsReview, la misma comprobación sí es vigente", () => {
    expect(deriveVerification({ evidence: [chk(10)], level: 2 }, NOW).verification?.status).toBe("verified");
  });
});

describe("suficiencia y coherencia de la evidencia (assessEvidence)", () => {
  const f = (o: Partial<Features>): Features => ({ ...emptyFeatures(), ...o });
  const checked = (features: Features) => ({ basis: "safebite_checked" as const, features });
  it("una comprobación parcial (pocas características) no puede verificar", () => {
    expect(assessEvidence(checked(f({ separateArea: "yes", separateUtensils: "yes" })), 1)).toContain("too_few");
    expect(assessEvidence(checked(f({ separateArea: "yes", separateUtensils: "yes", dedicatedFryer: "no" })), 1)).toEqual([]);
  });
  it("«sin datos» no cuenta como respuesta", () => {
    expect(assessEvidence(checked(emptyFeatures()), 1)).toContain("too_few");
  });
  it("la declaración del local nunca puede verificar", () => {
    expect(assessEvidence({ basis: "venue_declared", features: f({ separateArea: "yes", separateUtensils: "yes", dedicatedFryer: "yes" }) }, 1)).toContain("not_checked");
  });
  it("cocina exclusiva «sí» con una separación «no» es incoherente", () => {
    expect(assessEvidence(checked(f({ exclusiveKitchen: "yes", separateArea: "yes", separateUtensils: "yes", dedicatedFryer: "no" })), 1)).toContain("contradiction");
  });
  it("nivel 3 declarado exige cocina exclusiva «sí»", () => {
    const base = f({ separateArea: "yes", separateUtensils: "yes", dedicatedFryer: "yes" });
    expect(assessEvidence(checked(base), 3)).toContain("level3_needs_exclusive");
    expect(assessEvidence(checked({ ...base, exclusiveKitchen: "yes" }), 3)).toEqual([]);
    expect(assessEvidence(checked({ ...base, exclusiveKitchen: "no" }), 3)).toContain("level3_needs_exclusive");
  });
  it("nivel 2 declarado exige protocolo «sí» o al menos dos separaciones «sí»", () => {
    expect(assessEvidence(checked(f({ separateArea: "yes", staffTraining: "yes", dedicatedFryer: "no" })), 2)).toContain("level2_needs_protocol");
    expect(assessEvidence(checked(f({ crossContactProtocol: "yes", staffTraining: "yes", dedicatedFryer: "no" })), 2)).toEqual([]);
    expect(assessEvidence(checked(f({ separateArea: "yes", separateUtensils: "yes", staffTraining: "no" })), 2)).toEqual([]);
  });
  it("nivel 0/1 no exigen más que las 3 respuestas", () => {
    const x = checked(f({ staffTraining: "no", dedicatedFryer: "no", separateArea: "no" }));
    expect(assessEvidence(x, 0)).toEqual([]);
    expect(assessEvidence(x, 1)).toEqual([]);
  });
  it("una comprobación insuficiente o incoherente NO verifica aunque exista (defensa en profundidad)", () => {
    const partial = rec({ checkedAt: daysAgo(5), features: f({ separateArea: "yes" }) });
    const d = deriveVerification({ evidence: [partial], level: 1 }, NOW);
    expect(d.verification).toBeUndefined();
    expect(d.state.status).toBe("pending");
  });
  it("una comprobación parcial más reciente NO anula una completa anterior (queda en el historial)", () => {
    const good = rec({ checkedAt: daysAgo(40), features: f({ separateArea: "yes", separateUtensils: "yes", dedicatedFryer: "yes" }) });
    const partial = rec({ checkedAt: daysAgo(2), features: f({ separateArea: "yes" }) });
    const d = deriveVerification({ evidence: [good, partial], level: 2 }, NOW);
    expect(d.verification?.at).toBe(daysAgo(40));
  });
  it("el nivel 3 declarado sin cocina exclusiva comprobada no queda como verificado", () => {
    const c = rec({ checkedAt: daysAgo(5), features: f({ separateArea: "yes", separateUtensils: "yes", dedicatedFryer: "yes" }) });
    expect(deriveVerification({ evidence: [c], level: 3 }, NOW).verification).toBeUndefined();
  });
  it("los datos heredados de la 001 se respetan (comprobación sin detalle hecha por un moderador)", () => {
    expect(deriveVerification({ evidence: [], legacy: { at: daysAgo(10), note: "Web oficial revisada" }, level: 3 }, NOW).verification).toBeDefined();
  });
});
