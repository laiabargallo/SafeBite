import { describe as suite, expect, it } from "vitest";
import {
  acceptCandidate, analyzeReview, classifyCandidate, countByGoogle, countByLevel, countByTrust, describe, matchesFilters,
  summarizeReviews, trustOf, verificationOf, googleState, type Classified, type Filters, type Row, type SafetyLevel, type SourceKind,
} from "./classification";

// Datos de PRUEBA: ninguno de estos locales existe.
const OSM_ONLY: Classified = { level: 3, sources: ["osm"] };                   // diet:gluten_free=only
const OSM_YES: Classified = { level: 1, sources: ["osm"] };                    // diet:gluten_free=yes
const VERIFIED: Classified = { level: 2, sources: ["community", "safebite"], verification: { at: "2026-01-01T00:00:00Z", note: "Carta oficial revisada (dato de prueba)" } };

suite("reseñas: solo el texto cuenta y ninguna reseña asigna nivel", () => {
  it("«100% recomendable, tienen opciones sin gluten»: menciona gluten, sin aviso, sin 100%", () => {
    const a = analyzeReview("100% recomendable, tienen opciones sin gluten");
    expect(a.mentionsGluten).toBe(true);
    expect(a.caution).toEqual([]);
    expect(classifyCandidate(summarizeReviews([{ text: "100% recomendable, tienen opciones sin gluten" }])).level).toBe(0);
  });
  it("«All the dishes were great, they have a gluten free pizza»: mención, nivel 0", () => {
    const t = "All the dishes were great, they have a gluten free pizza";
    expect(analyzeReview(t).mentionsGluten).toBe(true);
    expect(analyzeReview(t).caution).toEqual([]);
    expect(classifyCandidate(summarizeReviews([{ text: t }])).level).toBe(0);
  });
  it("«Me sentó fatal siendo celíaca»: testimonio de reacción adversa", () => {
    const a = analyzeReview("Me sentó fatal siendo celíaca");
    expect(a.mentionsGluten).toBe(true);
    expect(a.caution).toContain("reaction");
  });
  it("«Tuve problemas por el gluten»: aviso", () => {
    expect(analyzeReview("Tuve problemas por el gluten").caution).toContain("problem");
  });
  it("«No pudieron garantizar la contaminación cruzada»: aviso (sin la palabra gluten)", () => {
    const a = analyzeReview("No pudieron garantizar la contaminación cruzada");
    expect(a.caution).toEqual(expect.arrayContaining(["cross", "guarantee"]));
  });
  it("«Nos pusieron pan normal»: aviso", () => {
    expect(analyzeReview("Nos pusieron pan normal").caution).toContain("served");
  });
  it("«Tenen opcions sense gluten» (ca): mención, sin aviso", () => {
    const a = analyzeReview("Tenen opcions sense gluten");
    expect(a.mentionsGluten).toBe(true);
    expect(a.caution).toEqual([]);
  });
  it("«Tenen una cuina exclusiva sense gluten»: no sube a 100%", () => {
    const t = "Tenen una cuina exclusiva sense gluten";
    expect(analyzeReview(t).mentionsGluten).toBe(true);
    const c = classifyCandidate(summarizeReviews([{ text: t }]));
    expect(c.level).toBe(0);
    expect(c.trust).toBe("reviews");
  });
  it("«No he tenido ningún problema»: ni mención ni aviso", () => {
    const a = analyzeReview("No he tenido ningún problema");
    expect(a.mentionsGluten).toBe(false);
    expect(a.caution).toEqual([]);
  });
  it("negaciones: «sin problemas con el gluten» no es aviso", () => {
    expect(analyzeReview("Fuimos sin ningún problema con el gluten").caution).toEqual([]);
    expect(analyzeReview("Sin reacciones, somos celíacos").caution).toEqual([]);
  });
  it("«no tienen opciones sin gluten»: aviso de falta de opciones", () => {
    expect(analyzeReview("No tienen opciones sin gluten").caution).toContain("unavailable");
  });
  it("las estrellas no intervienen: el mismo texto da el mismo resultado", () => {
    // analyzeReview no recibe la valoración: una reacción adversa con 5 estrellas sigue siendo aviso.
    expect(analyzeReview("Me puse mala por el gluten, aun así 5 estrellas").caution.length).toBeGreaterThan(0);
  });
  it("cuenta el número real de reseñas analizadas", () => {
    const s = summarizeReviews([{ text: "Opciones sin gluten" }, { text: "Muy rico" }, { text: "Me sentó fatal siendo celíaca" }]);
    expect(s).toEqual({ analyzed: 3, mentions: 2, cautions: 1 });
  });
});

suite("candidatos de Google: localizables, pero nunca clasificados", () => {
  it("encontrado por Google sin reseñas visibles: se muestra, nivel 0, información insuficiente", () => {
    const ev = summarizeReviews([]);
    expect(acceptCandidate({ ...ev, nameSaysGluten: false, viaGlutenQuery: true, food: true })).toBe(true);
    expect(classifyCandidate(ev)).toEqual({ level: 0, trust: "insufficient", caution: false });
  });
  it("sin reseñas ni resultado de la búsqueda «gluten» no se enseña", () => {
    expect(acceptCandidate({ mentions: 0, cautions: 0, nameSaysGluten: false, viaGlutenQuery: false, food: true })).toBe(false);
  });
  it("nombre con «gluten»: localizable pero nivel 0 e información insuficiente", () => {
    const ev = summarizeReviews([]);
    expect(acceptCandidate({ ...ev, nameSaysGluten: true, viaGlutenQuery: false, food: true })).toBe(true);
    expect(classifyCandidate(ev)).toEqual({ level: 0, trust: "insufficient", caution: false });
  });
  it("ausencia de reseñas negativas no es garantía: 5 reseñas positivas siguen en nivel 0 y sin verificar", () => {
    const ev = summarizeReviews(Array.from({ length: 5 }, () => ({ text: "Genial, tienen opciones sin gluten" })));
    const c = classifyCandidate(ev);
    expect(c.level).toBe(0);
    expect(c.trust).toBe("reviews");
    expect(c.caution).toBe(false);
  });
  it("con avisos se muestra con precaución, también en nivel 0", () => {
    const c = classifyCandidate(summarizeReviews([{ text: "Me sentó fatal siendo celíaca" }]));
    expect(c).toEqual({ level: 0, trust: "reviews", caution: true });
  });
});

suite("declarado ≠ verificado", () => {
  it("OSM only: 100% DECLARADO, no verificado", () => {
    expect(OSM_ONLY.level).toBe(3);
    expect(trustOf(OSM_ONLY)).toBe("declared");
  });
  it("OSM yes: opciones, declarado", () => {
    expect(trustOf(OSM_YES)).toBe("declared");
  });
  it("verificado manualmente por SafeBite: solo con fuente safebite y evidencia", () => {
    expect(trustOf(VERIFIED)).toBe("verified");
  });
  it("«safebite» sin evidencia no cuenta como verificado", () => {
    expect(trustOf({ level: 3, sources: ["safebite"] })).toBe("insufficient");
    expect(trustOf({ level: 3, sources: ["community"], verification: VERIFIED.verification })).toBe("declared");
  });
  it("un registro antiguo con verified=true y sin fecha/nota NO es verificación", () => {
    expect(verificationOf({ verified: true })).toBeUndefined();
    expect(verificationOf({ verified: true, verified_at: "2026-01-01T00:00:00Z" })).toBeUndefined();
    expect(verificationOf({ verified: true, verified_at: null, verification_note: "nota" })).toBeUndefined();
    expect(verificationOf({ verified: false, verified_at: "2026-01-01T00:00:00Z", verification_note: "nota" })).toBeUndefined();
    expect(verificationOf({ verified: true, verified_at: "2026-01-01T00:00:00Z", verification_note: "Carta revisada" })).toEqual({ at: "2026-01-01T00:00:00Z", note: "Carta revisada" });
  });
  it("una propuesta de la comunidad sin nivel es información insuficiente, no declarada", () => {
    expect(trustOf({ level: 0, sources: ["community"] })).toBe("insufficient");
    expect(trustOf({ level: 1, sources: ["community"] })).toBe("declared");
  });
  it("Google nunca es fuente que declare ni verifique", () => {
    expect(trustOf({ level: 3, sources: ["google"] })).toBe("insufficient");
    expect(trustOf({ level: 0, sources: ["google"] })).toBe("insufficient");
  });
});

suite("señales nuevas de Google sobre locales ya conocidos", () => {
  it("verificado + nueva señal de incidencia: sigue verificado, mismo nivel, y avisa", () => {
    const d = describe(VERIFIED, summarizeReviews([{ text: "Me sentó fatal siendo celíaca" }]));
    expect(d.trust).toBe("verified");
    expect(d.level).toBe(VERIFIED.level);
    expect(d.caution).toBe(true);
    expect(d.sources).toEqual(expect.arrayContaining(["community", "safebite", "google"]));
  });
  it("OSM only + reseñas positivas: no cambia ni el nivel ni la fiabilidad; solo añade la fuente Google", () => {
    const d = describe(OSM_ONLY, summarizeReviews([{ text: "Todo sin gluten, 100% celíacos" }]));
    expect(d).toEqual({ level: 3, trust: "declared", sources: ["osm", "google"], caution: false });
  });
  it("OSM yes + reseñas que dicen 100%: sigue en nivel 1", () => {
    expect(describe(OSM_YES, summarizeReviews([{ text: "100% sin gluten, toda la carta" }])).level).toBe(1);
  });
  it("sin señal de Google no se añade la fuente", () => {
    expect(describe(OSM_YES).sources).toEqual(["osm"]);
  });
});

suite("invariante: nada automático produce verificación ni un nivel superior", () => {
  const texts = [
    "100% sin gluten, toda la carta, certificado", "Everything is gluten free, entire kitchen dedicated", "Tot és sense gluten",
    "Cocina exclusiva sin gluten", "Solo celíacos, obrador 100% sin gluten", "Tout est sans gluten", "100%", "",
    "Nos pusieron pan normal", "Me sentó fatal siendo celíaca",
  ];
  it("ninguna combinación de reseñas, nombre o resultado de búsqueda sube de nivel 0 ni verifica", () => {
    for (const reviews of [[], texts.map(text => ({ text })), ...texts.map(text => [{ text }])]) {
      for (const nameSaysGluten of [false, true]) for (const viaGlutenQuery of [false, true]) {
        const ev = summarizeReviews(reviews);
        if (!acceptCandidate({ ...ev, nameSaysGluten, viaGlutenQuery, food: true })) continue;
        const c = classifyCandidate(ev);
        expect(c.level).toBe(0);
        expect(["verified", "declared"]).not.toContain(c.trust);
      }
    }
  });
  it("describe() con cualquier señal conserva nivel y fiabilidad del registro", () => {
    const bases: Classified[] = [OSM_ONLY, OSM_YES, VERIFIED, { level: 0, sources: ["community"] }];
    for (const b of bases) for (const text of texts) {
      const d = describe(b, summarizeReviews([{ text }]));
      expect(d.level).toBe(b.level);
      expect(d.trust).toBe(trustOf(b));
    }
  });
  it("una fuente de Google añadida a un registro sin verificación no la crea", () => {
    const withGoogle: SourceKind[] = ["community", "google"];
    expect(trustOf({ level: 2, sources: withGoogle })).toBe("declared");
  });
});

suite("filtros y contadores", () => {
  const rows: Row[] = [
    { level: 3, trust: "declared" }, { level: 1, trust: "declared", google: "mentions" }, { level: 2, trust: "verified", google: "none" },
    { level: 0, trust: "reviews", google: "mentions" }, { level: 0, trust: "reviews", google: "mentions" }, { level: 0, trust: "insufficient", google: "none" },
  ];
  const F = (over: Partial<Filters> = {}): Filters => ({ minLevel: 0, trust: "all", google: "all", ...over });
  it("los candidatos (nivel 0) solo aparecen con «Todos» y nunca en filtros de nivel", () => {
    expect(countByLevel(rows, F())).toEqual({ 0: 6, 1: 3, 2: 2, 3: 1 });
    expect(rows.filter(r => matchesFilters(r, F({ minLevel: 1, trust: "reviews" })))).toEqual([]);
  });
  it("contadores de fiabilidad", () => {
    expect(countByTrust(rows, F())).toEqual({ all: 6, verified: 1, declared: 2, reviews: 2, insufficient: 1 });
    expect(countByTrust(rows, F({ minLevel: 2 }))).toEqual({ all: 2, verified: 1, declared: 1, reviews: 0, insufficient: 0 });
  });
  it("filtro de Google: con menciones frente a sin evidencia visible", () => {
    expect(countByGoogle(rows, F())).toEqual({ all: 6, mentions: 3, none: 2 });
    expect(rows.filter(r => matchesFilters(r, F({ google: "mentions" }))).every(r => r.google === "mentions")).toBe(true);
    // un local sin nada de Google no aparece en ninguno de los dos filtros de Google
    expect(matchesFilters({ level: 3, trust: "declared" }, F({ google: "none" }))).toBe(false);
    expect(matchesFilters({ level: 3, trust: "declared" }, F({ google: "mentions" }))).toBe(false);
  });
  it("googleState: sin señal → undefined; menciones → mentions; sin menciones → none", () => {
    expect(googleState(undefined)).toBeUndefined();
    expect(googleState({ analyzed: 5, mentions: 1, cautions: 0 })).toBe("mentions");
    expect(googleState({ analyzed: 5, mentions: 0, cautions: 0 })).toBe("none");
    expect(googleState({ analyzed: 0, mentions: 0, cautions: 0 })).toBe("none");
  });
  it("coherencia: para TODAS las combinaciones, el contador del filtro activo = lo que se muestra", () => {
    for (const minLevel of [0, 1, 2, 3] as SafetyLevel[]) for (const trust of ["all", "verified", "declared", "reviews", "insufficient"] as const) for (const google of ["all", "mentions", "none"] as const) {
      const f = F({ minLevel, trust, google });
      const shown = rows.filter(r => matchesFilters(r, f)).length;
      expect(countByLevel(rows, f)[minLevel]).toBe(shown);
      expect(countByTrust(rows, f)[trust]).toBe(shown);
      expect(countByGoogle(rows, f)[google]).toBe(shown);
    }
  });
  it("una verificación caducada no cuenta como verificación vigente", () => {
    const expired: Classified = { level: 2, sources: ["community", "safebite"], expired: { at: "2025-01-01" } };
    expect(trustOf(expired)).toBe("declared");
    expect(describe(expired).expiredAt).toBe("2025-01-01");
    expect(describe(VERIFIED).expiredAt).toBeUndefined();
  });
});
