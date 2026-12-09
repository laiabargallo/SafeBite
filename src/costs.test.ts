import { describe, expect, it } from "vitest";
import { AFTER, BEFORE, monthlyCost, monthlyEstimate, scenarioUsage } from "./costs";

describe("monthlyCost: tope gratuito por SKU y tramos graduados", () => {
  it("dentro del tope gratuito de cada SKU cuesta 0 (no hay un crédito general)", () => {
    expect(monthlyCost("autocomplete_request", 10_000)).toBe(0);
    expect(monthlyCost("text_search_pro", 5_000)).toBe(0);
    expect(monthlyCost("text_search_enterprise_atmosphere", 1_000)).toBe(0);
    expect(monthlyCost("place_photo", 1_000)).toBe(0);
  });
  it("el tope es independiente por SKU: 1.001 búsquedas Enterprise+Atmosphere ya cuestan, 1.001 Pro no", () => {
    expect(monthlyCost("text_search_enterprise_atmosphere", 1_001)).toBe(0.04);
    expect(monthlyCost("text_search_pro", 1_001)).toBe(0);
  });
  it("reproduce el ejemplo oficial de la lista de precios: 200.000 eventos de Autocomplete = 481,70 USD", () => {
    expect(monthlyCost("autocomplete_request", 200_000)).toBe(481.7);
  });
  it("graduado: el segundo tramo solo se aplica a los eventos que lo superan", () => {
    // Text Search Pro: 5.000 gratis, hasta 100.000 a 32 $, resto a 25,6 $
    expect(monthlyCost("text_search_pro", 100_000)).toBe(3040);
    expect(monthlyCost("text_search_pro", 150_000)).toBe(3040 + 1280);
  });
  it("«Places API Place Details Essentials (IDs Only)» es ilimitado y gratuito", () => {
    expect(monthlyCost("details_essentials_ids_only", 10_000_000)).toBe(0);
  });
  it("un SKU desconocido no inventa precio", () => {
    expect(monthlyCost("sku_inventado", 5)).toBeNull();
    const e = monthlyEstimate({ sku_inventado: 5, place_photo: 2000 });
    expect(e.unknownSkus).toEqual(["sku_inventado"]);
    expect(e.total).toBe(7);
  });
});

describe("escenarios antes/después", () => {
  it("después cuesta menos que antes en todos los tamaños y las peticiones de descubrimiento bajan de 9 a 1,5", () => {
    expect(BEFORE.discoverRequests).toBe(9); expect(AFTER.discoverRequests).toBe(1.5);
    for (const users of [100, 1000, 10_000, 100_000]) {
      const b = monthlyEstimate(scenarioUsage(users, BEFORE, "before")).total, a = monthlyEstimate(scenarioUsage(users, AFTER, "after")).total;
      expect(a, `${users} usuarios`).toBeLessThanOrEqual(b);
    }
  });
  it("con 100 usuarios, después de optimizar, solo las fotos superan su tope gratuito (1.000/mes)", () => {
    const e = monthlyEstimate(scenarioUsage(100, AFTER, "after"));
    expect(e.lines.filter(l => (l.cost ?? 0) > 0).map(l => l.sku)).toEqual(["place_photo"]);
    expect(e.total).toBe(9.8); // (2.400 − 1.000) fotos × 7 $/1.000
  });
});
