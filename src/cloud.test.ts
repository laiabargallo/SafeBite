import { beforeEach, describe, expect, it, vi } from "vitest";

// Cliente de Supabase simulado: registra las llamadas y devuelve lo que cada prueba prepare.
type Res = { data?: unknown; error?: { code?: string; message: string } | null };
const calls: { table: string; op: string; arg?: unknown }[] = [];
let script: (table: string, op: string, arg?: unknown) => Res = () => ({ data: [], error: null });

function chain(table: string, op: string, arg?: unknown) {
  const res = () => script(table, op, arg);
  const q: Record<string, unknown> = {};
  for (const m of ["eq", "order", "limit", "select"]) q[m] = () => q;
  q.maybeSingle = () => Promise.resolve(res());
  q.then = (ok: (r: Res) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(res()).then(ok, ko);
  return q;
}
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: (fn: string, arg: unknown) => { calls.push({ table: "rpc:" + fn, op: "rpc", arg }); return Promise.resolve(script("rpc:" + fn, "rpc", arg)); },
    from: (table: string) => ({
      select: (arg?: string) => { calls.push({ table, op: "select", arg }); return chain(table, "select", arg); },
      insert: (arg: unknown) => { calls.push({ table, op: "insert", arg }); return chain(table, "insert", arg); },
      update: (arg: unknown) => { calls.push({ table, op: "update", arg }); return chain(table, "update", arg); },
    }),
  }),
}));
vi.mock("./config", () => ({ SUPABASE_URL: "https://x.test", SUPABASE_KEY: "k", GOOGLE_PLACES_KEY: "" }));

const cloud = await import("./cloud");
const NOW = new Date("2026-06-01T12:00:00Z");
const FEATS = { exclusiveKitchen: "unknown", separateArea: "yes", separateUtensils: "yes", dedicatedFryer: "no", separateStorage: "unknown", staffTraining: "unknown", crossContactProtocol: "unknown" };
const row = (o: Record<string, unknown> = {}) => ({ id: "u1", name: "Local", city: "Barcelona", address: "Carrer Major 3", cuisine: "x", lat: 41.4, lng: 2.17, level: 2, notes: "", source_url: null, verified: false, ...o });
const ev = (o: Record<string, unknown> = {}) => ({ id: "e1", place_id: "u1", created_at: "2026-05-01T00:00:00Z", basis: "safebite_checked", source: "visit", checked_at: "2026-05-01", url: null, features: FEATS, observations: "Visita y carta revisada", ...o });

beforeEach(() => { calls.length = 0; script = () => ({ data: [], error: null }); });

describe("toRestaurant: verificación derivada de la evidencia", () => {
  it("aprobado sin evidencia ni marca: no verificado, pendiente", () => {
    const r = cloud.toRestaurant(row(), NOW);
    expect(r.verification).toBeUndefined();
    expect(r.sources).toEqual(["community"]);
    expect(r.review?.status).toBe("pending");
  });
  it("comprobación de SafeBite reciente + verified: verificado y con fuente safebite", () => {
    const r = cloud.toRestaurant(row({ verified: true, place_evidence: [ev()] }), NOW);
    expect(r.verification?.at).toBe("2026-05-01");
    expect(r.sources).toContain("safebite");
    expect(r.review?.status).toBe("verified");
    expect(r.evidence?.[0].features.dedicatedFryer).toBe("no");
  });
  it("la declaración del local NO verifica aunque el local tenga verified = true", () => {
    const r = cloud.toRestaurant(row({ verified: true, place_evidence: [ev({ basis: "venue_declared" })] }), NOW);
    expect(r.verification).toBeUndefined();
    expect(r.sources).not.toContain("safebite");
    expect(r.evidence).toHaveLength(1); // se conserva para mostrarla como «declarada»
  });
  it("evidencia sin la marca verified de un moderador no verifica", () => {
    expect(cloud.toRestaurant(row({ verified: false, place_evidence: [ev()] }), NOW).verification).toBeUndefined();
  });
  it("comprobación caducada: no es vigente, se conserva la fecha como historial", () => {
    const r = cloud.toRestaurant(row({ verified: true, place_evidence: [ev({ checked_at: "2025-10-01" })] }), NOW);
    expect(r.verification).toBeUndefined();
    expect(r.sources).not.toContain("safebite");
    expect(r.expired?.at).toBe("2025-10-01");
    expect(r.review?.status).toBe("expired");
  });
  it("respeta el periodo configurable", () => {
    const r = cloud.toRestaurant(row({ verified: true, place_evidence: [ev({ checked_at: "2026-03-01" })] }), NOW, { reviewDays: 60 });
    expect(r.review?.status).toBe("expired");
  });
  it("needs_review lo pone un moderador: pasa a «pendiente de revisión» sin perder la verificación vigente", () => {
    const r = cloud.toRestaurant(row({ verified: true, needs_review: true, place_evidence: [ev()] }), NOW);
    expect(r.review?.status).toBe("review_due");
    expect(r.verification).toBeUndefined(); // no se presenta como vigente
    expect(r.sources).not.toContain("safebite");
    expect(r.inReview?.at).toBe("2026-05-01"); // la comprobación anterior queda como historial
    expect(r.evidence).toHaveLength(1);
  });
  it("una comprobación parcial no verifica el local aunque tenga verified = true", () => {
    const r = cloud.toRestaurant(row({ verified: true, place_evidence: [ev({ features: { ...FEATS, separateUtensils: "unknown", dedicatedFryer: "unknown" } })] }), NOW);
    expect(r.verification).toBeUndefined();
    expect(r.review?.status).toBe("pending");
  });
  it("el nivel 3 declarado necesita cocina exclusiva comprobada", () => {
    expect(cloud.toRestaurant(row({ level: 3, verified: true, place_evidence: [ev()] }), NOW).verification).toBeUndefined();
    expect(cloud.toRestaurant(row({ level: 3, verified: true, place_evidence: [ev({ features: { ...FEATS, exclusiveKitchen: "yes", dedicatedFryer: "yes" } })] }), NOW).verification).toBeDefined();
  });
  it("datos antiguos de la 001 (fecha y nota, sin evidencia) cuentan como una comprobación sin detalle; no se inventan características", () => {
    const r = cloud.toRestaurant(row({ verified: true, verified_at: "2026-05-10T00:00:00Z", verification_note: "Web oficial revisada" }), NOW);
    expect(r.verification?.at).toBe("2026-05-10");
  });
  it("«verified» antiguo sin fecha ni nota no verifica", () => {
    expect(cloud.toRestaurant(row({ verified: true }), NOW).verification).toBeUndefined();
  });
  it("valores raros en las características se guardan como «sin datos»", () => {
    const r = cloud.toRestaurant(row({ verified: true, place_evidence: [ev({ features: { exclusiveKitchen: "true", separateArea: 1 } })] }), NOW);
    expect(Object.values(r.evidence![0].features).every(v => v === "unknown")).toBe(true);
  });
});

describe("fetchApproved", () => {
  it("pide la evidencia anidada y la configuración", async () => {
    script = (t) => t === "app_settings" ? { data: { review_days: 90, warn_days: 10 } } : { data: [row({ verified: true, place_evidence: [ev({ checked_at: "2026-02-20" })] })] };
    const list = await cloud.fetchApproved(NOW);
    expect(calls.find(c => c.table === "places")?.arg).toContain("place_evidence");
    expect(list[0].review?.status).toBe("expired"); // 90 días configurados
  });
  it("si la migración 002 no está aplicada, lee los locales sin evidencia", async () => {
    script = (t, _o, arg) => t === "places" && String(arg).includes("place_evidence") ? { error: { code: "PGRST200", message: "no relationship" } } : t === "places" ? { data: [row()] } : { error: { code: "42P01", message: "x" } };
    const list = await cloud.fetchApproved(NOW);
    expect(list).toHaveLength(1);
    expect(list[0].review?.status).toBe("pending");
  });
  it("sin tabla de ajustes se usan 180 días", async () => {
    script = (t) => t === "app_settings" ? { error: { code: "42P01", message: "x" } } : { data: [] };
    expect(await cloud.fetchSettings()).toEqual({ reviewDays: 180, warnDays: 30 });
  });
});

describe("submitReport", () => {
  it("no llega a la red con un motivo o texto inválido", async () => {
    await expect(cloud.submitReport("cloud-u1", "spam" as never, "")).rejects.toMatchObject({ code: "invalid" });
    await expect(cloud.submitReport("cloud-u1", "other", "mira https://spam.test")).rejects.toMatchObject({ code: "invalid" });
    await expect(cloud.submitReport("cloud-u1", "other", "x".repeat(501))).rejects.toMatchObject({ code: "invalid" });
    expect(calls).toHaveLength(0);
  });
  it("envía solo motivo, texto y el local (sin nivel, verificación ni datos de la persona)", async () => {
    await cloud.submitReport("cloud-u1", "closed", " Parece cerrado ");
    expect(calls[0]).toMatchObject({ table: "place_reports", op: "insert", arg: { place_id: "u1", reason: "closed", details: "Parece cerrado" } });
    expect(Object.keys(calls[0].arg as object).sort()).toEqual(["details", "place_id", "reason"]);
  });
  it.each([["report_limit:daily", "daily_limit"], ["report_limit:place", "place_limit"], ["report_limit:open", "open_limit"]])("traduce el límite %s", async (msg, code) => {
    script = () => ({ error: { code: "P0001", message: msg } });
    await expect(cloud.submitReport("cloud-u1", "other", "")).rejects.toMatchObject({ code });
  });
  it("sin la migración 002 avisa de que no está disponible", async () => {
    script = () => ({ error: { code: "42P01", message: "relation does not exist" } });
    await expect(cloud.submitReport("cloud-u1", "other", "")).rejects.toMatchObject({ code: "unavailable" });
  });
});

describe("submitPlace", () => {
  const p = { name: "N", city: "C", address: "A", cuisine: "x", lat: 1, lng: 2, level: 0 as const, notes: "", googlePlaceId: "ChIJabcdefghijk" };
  it("guarda el place_id de Google (solo el identificador)", async () => {
    await cloud.submitPlace(p);
    expect(calls[0].arg).toMatchObject({ google_place_id: "ChIJabcdefghijk" });
  });
  it("si la columna no existe aún, reintenta sin ella", async () => {
    let n = 0;
    script = () => (n++ === 0 ? { error: { code: "PGRST204", message: "column" } } : { error: null });
    await cloud.submitPlace(p);
    expect(calls).toHaveLength(2);
    expect(calls[1].arg).not.toHaveProperty("google_place_id");
  });
  it("un place_id repetido se comunica como duplicado", async () => {
    script = () => ({ error: { code: "23505", message: "duplicate key" } });
    await expect(cloud.submitPlace(p)).rejects.toThrow(cloud.DUPLICATE_PLACE);
  });
});

describe("administración: RPC atómicas (cambio + registro en una transacción)", () => {
  const rec = { basis: "safebite_checked" as const, source: "visit" as const, checkedAt: "2026-05-01", url: "https://x.test/a", features: FEATS as never, observations: "Visita realizada" };
  it("el motivo es obligatorio y no se llama a la red sin él", async () => {
    await expect(cloud.adminModerate("u1", "approve", " a ")).rejects.toThrow("REASON_REQUIRED");
    expect(calls).toHaveLength(0);
  });
  it("adminModerate llama a UNA sola RPC; el cliente no escribe en el registro ni en las tablas", async () => {
    await cloud.adminModerate("u1", "set_level", "Se corrige el nivel", 2);
    expect(calls).toEqual([{ table: "rpc:admin_moderate_place", op: "rpc", arg: { p_place: "u1", p_action: "set_level", p_reason: "Se corrige el nivel", p_level: 2 } }]);
  });
  it("evidencia: guardar parcial y verificar son la misma RPC con p_verify distinto", async () => {
    await cloud.adminRecordEvidence("u1", rec, false, "Comprobación parcial");
    await cloud.adminRecordEvidence("u1", rec, true, "Verificado tras visita");
    expect(calls.map(c => (c.arg as { p_verify: boolean }).p_verify)).toEqual([false, true]);
    expect(calls.every(c => c.table === "rpc:admin_record_evidence")).toBe(true);
  });
  it("rechaza una comprobación de SafeBite sin web ni observación, sin llamar a la red", async () => {
    await expect(cloud.adminRecordEvidence("u1", { ...rec, url: undefined, observations: undefined }, true, "motivo válido")).rejects.toThrow("INVALID_EVIDENCE");
    expect(calls).toHaveLength(0);
  });
  it("si la base rechaza (evidencia insuficiente, permiso), el error llega tal cual", async () => {
    script = () => ({ error: { message: "evidence_insufficient:too_few" } });
    await expect(cloud.adminRecordEvidence("u1", rec, true, "motivo válido")).rejects.toThrow("evidence_insufficient:too_few");
  });
  it("sin la migración 003 se avisa con un error propio", async () => {
    script = () => ({ error: { code: "PGRST202", message: "not found" } });
    await expect(cloud.adminModerate("u1", "approve", "motivo válido")).rejects.toThrow(cloud.MIGRATION_003_MISSING);
  });
  it("avisos y ajustes también van por RPC", async () => {
    await cloud.adminResolveReport("r1", "accepted", "ok", true, "Se revisa");
    await cloud.adminSaveSettings({ reviewDays: 120, warnDays: 20 }, "Se acorta el periodo");
    expect(calls.map(c => c.table)).toEqual(["rpc:admin_resolve_report", "rpc:admin_save_settings"]);
  });
});

describe("privacidad: columnas explícitas", () => {
  it("las lecturas no piden * ni identificadores de colaboradores o moderadores", async () => {
    script = () => ({ data: [], error: null });
    await cloud.fetchApproved(NOW); await cloud.adminPlaces(); await cloud.adminEvidence(); await cloud.adminReports(); await cloud.adminLogList();
    const args = calls.filter(c => c.op === "select" && c.table !== "app_settings").map(c => String(c.arg));
    for (const a of args) {
      expect(a).not.toMatch(/user_id|created_by|reporter_id|resolved_by|admin_id/);
      expect(a.trim()).not.toBe("*");
    }
  });
});
