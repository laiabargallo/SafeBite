import { describe, expect, it } from "vitest";
import { Budget, COMBOS, EXTRA_TERMS, TERM_LANG, hiddenCandidates, rankByCount, reconcile, splitByCount, Diagnostics, TERMS, boundsAttr, cellText, classifyUrl, compareCombo, estimateTermExperiment, overlap, redact, seedVerified, summarizeMatrix, toCSV } from "./lib.js";

describe("términos pedidos", () => {
  it("incluye exactamente los 8 de la petición", () => {
    expect(TERMS).toEqual(["gluten", "sin gluten", "sense gluten", "gluten free", "celíaco", "celíac", "celiac", "contaminación cruzada"]);
    expect(COMBOS.length).toBeGreaterThan(0);
  });
});

describe("Budget", () => {
  it("bloquea lo que no cabe y no gasta nada si falla", () => {
    const b = new Budget(5);
    b.spend(3, "a");
    expect(() => b.spend(3, "b")).toThrow(/Presupuesto agotado/);
    expect(b.spent).toBe(3);
    b.raise(10); b.spend(3, "b");
    expect(b.remaining).toBe(4);
  });
  it("raise no puede bajar el tope", () => { const b = new Budget(5); b.raise(2); expect(b.max).toBe(5); });
});

describe("Diagnostics", () => {
  it("separa instanciaciones, actualizaciones y red, y calcula deltas", () => {
    const d = new Diagnostics();
    const a = d.snapshot();
    d.instantiate("gmp-advanced-place-search"); d.update("gmp-place-text-search-request", "text-query", "x"); d.load();
    d.recordNet("https://places.googleapis.com/$rpc/google.maps.places.v1.Places/SearchText?key=SECRETO");
    d.recordNet("https://lh3.googleusercontent.com/p/abc");
    d.recordNet("https://example.com/otra"); // no es de Google: se ignora
    d.instantiate("gmp-place-name", true);
    const x = Diagnostics.delta(a, d.snapshot());
    expect(x.children).toBe(1);
    expect(x).toMatchObject({ inst: 1, updates: 1, loads: 1, netTotal: 2 });
    expect(x.net).toEqual({ "places-ui": 1, photo: 1 });
    expect(JSON.stringify(d.netList)).not.toContain("SECRETO");
  });
  it("classifyUrl ignora hosts ajenos y URLs inválidas", () => {
    expect(classifyUrl("https://example.com/x")).toBeNull();
    expect(classifyUrl("::::")).toBeNull();
    expect(classifyUrl("https://maps.googleapis.com/maps/api/js?key=k")?.kind).toBe("maps-js");
  });
});

describe("matriz de términos", () => {
  const m = { a: { gluten: 3, celiac: 0 }, b: { gluten: 0, celiac: 0 }, c: { gluten: undefined, celiac: "x" } };
  it("distingue con coincidencias, sin ellas y sin dato", () => {
    expect(summarizeMatrix(m, ["gluten", "celiac"])).toEqual({ withMatch: ["a"], without: ["b"], unknown: ["c"] });
  });
  it("cellText", () => { expect(cellText(2)).toBe("2"); expect(cellText(undefined)).toBe("—"); expect(cellText(null)).toBe("n/d"); });
  it("compareCombo describe la semántica sin afirmarla", () => {
    expect(compareCombo({ a: 2, b: 3, ab: 4 }, ["a", "b"], "ab").verdict).toBe("compatible con unión");
    expect(compareCombo({ a: 2, b: 3, ab: 1 }, ["a", "b"], "ab").verdict).toMatch(/restrictivo/);
    expect(compareCombo({ a: 2, b: 3, ab: 9 }, ["a", "b"], "ab").verdict).toMatch(/mayor/);
    expect(compareCombo({ a: 2 }, ["a", "b"], "ab").verdict).toBe("n/d");
  });
  it("estimación del experimento", () => {
    expect(estimateTermExperiment({ places: 5, terms: 8, combos: 3 })).toEqual({ instantiations: 6, updates: 55, worstCase: 61, bestCase: 6 });
  });
  it("overlap", () => { expect(overlap(["a", "b"], ["b", "c"])).toBeCloseTo(1 / 3); expect(overlap([], [])).toBe(1); });
});

describe("utilidades", () => {
  it("boundsAttr", () => {
    expect(boundsAttr({ south: 41.1, west: 1.2, north: 41.2, east: 1.3 })).toBe("41.1,1.2|41.2,1.3");
    expect(boundsAttr({ south: NaN })).toBeNull();
  });
  it("redact oculta claves de Google", () => {
    const k = "AIza" + "x".repeat(30);
    expect(redact(`https://maps.googleapis.com/x?key=${k}&a=1 y ${k}`)).not.toContain(k);
    expect(redact("a?token=abc&b=2")).toBe("a?token=***&b=2");
  });
  it("toCSV escapa y redacta", () => {
    expect(toCSV([{ a: 'x,"y"', b: 1 }])).toBe('a,b\n"x,""y""",1');
    expect(toCSV([])).toBe("");
  });
  it("seedVerified marca todo como PRUEBA", () => {
    const s = seedVerified(["p1", "p2", "p3", "p4"], 1);
    expect(Object.keys(s)).toEqual(["p1", "p2", "p3"]);
    for (const v of Object.values(s)) { expect(v.test).toBe(true); expect(v.label).toMatch(/DATO DE PRUEBA/); }
  });
});

describe("escaneo, filtro, orden y conciliación", () => {
  const counts = { a: 0, b: 3, c: 3, d: 1, e: undefined, f: "x" };
  const ids = ["a", "b", "c", "d", "e", "f"];
  it("splitByCount", () => { expect(splitByCount(ids, counts)).toEqual({ match: ["b", "c", "d"], none: ["a"], unknown: ["e", "f"] }); });
  it("rankByCount ordena desc, estable, y excluye sin coincidencias/sin dato", () => { expect(rankByCount(ids, counts)).toEqual(["b", "c", "d"]); });
  it("hiddenCandidates", () => { expect(hiddenCandidates(ids, counts, ["b"])).toEqual(["c", "d"]); expect(hiddenCandidates(ids, counts, undefined)).toEqual(["b", "c", "d"]); });
  it("reconcile no inventa cifras", () => {
    expect(reconcile({ inst: 5, updates: 3, billed: "" }).verdict).toMatch(/pendiente/);
    expect(reconcile({ inst: 5, updates: 3, billed: 5 }).verdict).toMatch(/\(a\)/);
    expect(reconcile({ inst: 5, updates: 3, billed: 8 }).verdict).toMatch(/\(b\)/);
    expect(reconcile({ inst: 5, updates: 3, billed: 2 }).verdict).toMatch(/menor/);
    expect(reconcile({ inst: 5, updates: 3, billed: 40 }).verdict).toMatch(/no coincide/);
  });
  it("términos extra y idioma", () => { expect(EXTRA_TERMS.every(t => TERM_LANG[t])).toBe(true); expect(TERM_LANG["sense gluten"]).toBe("ca"); });
});
