import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { SKUS } from "../../../src/costs.ts";
import { DISCOVER_QUERIES, handle, plan, type Deps } from "./handler.ts";

const KEY = "SERVER-KEY-NOT-REAL-0001";
const ORIGIN = "https://app.example.test";
const PID = "ChIJabcdefghijklmnop";
const PHOTO = "places/ChIJabcdefghijklmnop/photos/AbCdEfGhIjKlMnOpQrSt";

function mk(over: Partial<Deps> = {}, upstream?: (url: string, init: RequestInit) => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const logs: Record<string, unknown>[] = [];
  const used: Record<string, number> = {};
  const errors: string[] = [];
  const rate: Record<string, number> = {};
  const deps: Deps = {
    env: { googleKey: KEY, rateSalt: "salt", allowedOrigins: [ORIGIN], perMinute: 3, perDay: 100, globalPerMinute: 50 },
    fetch: (async (url: string, init: RequestInit) => { calls.push({ url, init }); return upstream ? upstream(url, init) : new Response(JSON.stringify({ places: [] }), { status: 200 }); }) as unknown as typeof fetch,
    consume: async (op, sku) => { used[`${op}:${sku}`] = (used[`${op}:${sku}`] ?? 0) + 1; return "ok"; },
    recordError: async (op, sku) => { errors.push(`${op}:${sku}`); },
    rateHit: async (b, _w, max) => { rate[b] = (rate[b] ?? 0) + 1; return rate[b] <= max; },
    log: l => logs.push(l),
    now: () => new Date("2026-06-01T10:00:00Z"),
    ...over,
  };
  return { deps, calls, logs, used, errors };
}
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://fn.test/google-places", { method: "POST", body: JSON.stringify(body), headers: { origin: ORIGIN, "x-forwarded-for": "203.0.113.9", ...headers } });
const disc = { action: "discover", lang: "es", lat: 41.38, lng: 2.17, radiusM: 5000, query: 0 };

describe("validación: no es un proxy abierto", () => {
  it.each([
    [{}], [{ action: "searchText" }], [{ action: "discover", lang: "xx", lat: 1, lng: 1, radiusM: 1000, query: 0 }],
    [{ ...disc, lat: 91 }], [{ ...disc, lng: NaN }], [{ ...disc, query: 9 }], [{ ...disc, query: "gluten" }], [{ ...disc, pageToken: "../../x?y" }],
    [{ action: "match", lang: "es", lat: 1, lng: 1, text: "a" }], [{ action: "match", lang: "es", lat: 1, lng: 1, text: "x".repeat(81) }],
    [{ action: "name", lang: "es", lat: 1, lng: 1, text: "a\u0000b" }], [{ action: "name", lang: "es", lat: 1, lng: 1, text: "<script>" }],
    [{ action: "autocomplete", lang: "es", lat: 1, lng: 1, input: "ab", sessionToken: "12345678" }],
    [{ action: "autocomplete", lang: "es", lat: 1, lng: 1, input: "abc", sessionToken: "x" }],
    [{ action: "place", lang: "es", placeId: "../../v1/places", sessionToken: "12345678" }],
    [{ action: "photo_ref", placeId: "x" }], [{ action: "photo", name: "places/x/photos/y/media?key=1", width: 400 }],
    [{ action: "photo", name: PHOTO, width: 5000 }], [{ action: "photo", name: PHOTO, width: 100.5 }],
    [{ action: "info", placeId: PID, lang: "de" }],
  ])("rechaza %j", body => { expect(() => plan(body)).toThrow(); });
  it.each([null, [], "x", 3])("rechaza un cuerpo que no es objeto: %j", b => { expect(() => plan(b)).toThrow(); });

  it("el cliente no puede elegir URL, método, máscara ni cabeceras: se ignoran los campos extra", () => {
    const p = plan({ ...disc, url: "https://evil.test", method: "DELETE", mask: "*", headers: { "X-Goog-Api-Key": "x" } });
    expect(p.url).toBe("https://places.googleapis.com/v1/places:searchText");
    expect(p.method).toBe("POST");
    expect(p.mask).toContain("places.reviews");
    expect(JSON.stringify(p.body)).not.toContain("evil");
  });
  it("las URL siempre son de places.googleapis.com/v1", () => {
    for (const b of [disc, { action: "place", lang: "es", placeId: PID, sessionToken: "12345678" }, { action: "photo_ref", placeId: PID }, { action: "info", placeId: PID, lang: "ca" }, { action: "photo", name: PHOTO, width: 400 }]) {
      expect(plan(b).url.startsWith("https://places.googleapis.com/v1/")).toBe(true);
    }
  });
  it("la consulta de descubrimiento sale de una lista fija por idioma", () => {
    expect((plan({ ...disc, lang: "fr", query: 2 }).body as { textQuery: string }).textQuery).toBe(DISCOVER_QUERIES.fr[2]);
  });
  it("el radio se acota a 1–50 km y se pide pageSize 20", () => {
    const b = plan({ ...disc, radiusM: 9e9 }).body as { pageSize: number; locationRestriction: { rectangle: { high: { latitude: number } } } };
    expect(b.pageSize).toBe(20);
    expect(b.locationRestriction.rectangle.high.latitude - 41.38).toBeLessThan(0.5);
  });
  it("máscara y SKU por operación: reseñas = Enterprise+Atmosphere; localizar y nombre = Pro; fotos = solo IDs", () => {
    expect(plan(disc).sku).toBe("text_search_enterprise_atmosphere");
    expect(plan({ action: "match", lang: "es", lat: 1, lng: 1, text: "Bar Pepe" }).sku).toBe("text_search_pro");
    const name = plan({ action: "name", lang: "es", lat: 1, lng: 1, text: "Bar Pepe" });
    expect(name.sku).toBe("text_search_pro");
    expect(name.mask).not.toMatch(/rating|reviews|userRatingCount/);
    expect(plan({ action: "photo_ref", placeId: PID }).mask).toBe("photos");
    expect(plan({ action: "photo_ref", placeId: PID }).sku).toBe("details_essentials_ids_only");
  });
});

describe("handle: seguridad de la petición", () => {
  it("origen no permitido → 403, sin llamar a Google ni consumir cupo", async () => {
    const { deps, calls, used } = mk();
    const r = await handle(post(disc, { origin: "https://evil.test" }), deps);
    expect(r.status).toBe(403);
    expect(calls).toHaveLength(0); expect(used).toEqual({});
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
  });
  it("sin origen (herramienta de línea de comandos) → 403", async () => {
    const { deps } = mk();
    const req = new Request("https://fn.test/", { method: "POST", body: JSON.stringify(disc) });
    expect((await handle(req, deps)).status).toBe(403);
  });
  it("OPTIONS (preflight) responde 204 solo al origen permitido", async () => {
    const { deps } = mk();
    const ok = await handle(new Request("https://fn.test/", { method: "OPTIONS", headers: { origin: ORIGIN } }), deps);
    expect(ok.status).toBe(204); expect(ok.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect((await handle(new Request("https://fn.test/", { method: "OPTIONS", headers: { origin: "https://evil.test" } }), deps)).status).toBe(403);
  });
  it("método distinto de POST → 405", async () => {
    const { deps } = mk();
    expect((await handle(new Request("https://fn.test/", { method: "GET", headers: { origin: ORIGIN } }), deps)).status).toBe(405);
  });
  it("cuerpo inválido → 400 y no gasta cupo ni llama a Google", async () => {
    const { deps, calls, used } = mk();
    const r = await handle(post({ action: "searchText", url: "https://x" }), deps);
    expect(r.status).toBe(400);
    expect(calls).toHaveLength(0); expect(used).toEqual({});
  });
  it("cuerpo demasiado grande → 413", async () => {
    const { deps } = mk();
    expect((await handle(post({ ...disc, junk: "x".repeat(5000) }), deps)).status).toBe(413);
  });
  it("sin clave configurada → 503 not_configured", async () => {
    const { deps } = mk({ env: { googleKey: "", rateSalt: "s", allowedOrigins: [ORIGIN], perMinute: 3, perDay: 9, globalPerMinute: 9 } });
    const r = await handle(post(disc), deps);
    expect(r.status).toBe(503); expect(await r.json()).toEqual({ error: "not_configured" });
  });
});

describe("handle: llamada a Google y no filtración de la clave", () => {
  it("la clave y la máscara viajan SOLO en cabeceras hacia Google; la respuesta no la contiene", async () => {
    const { deps, calls } = mk({}, () => new Response(JSON.stringify({ places: [{ id: "a" }] }), { status: 200 }));
    const r = await handle(post(disc), deps);
    const body = await r.text();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(body).not.toContain(KEY);
    expect(calls).toHaveLength(1);
    expect((calls[0].init.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe(KEY);
    expect(calls[0].url).not.toContain(KEY);
    expect(String(calls[0].init.body)).not.toContain(KEY);
  });
  it("un error de Google no se reenvía: solo una categoría, sin clave ni mensaje original", async () => {
    const { deps, logs, errors } = mk({}, () => new Response(JSON.stringify({ error: { message: `API key ${KEY} not valid for referrer` } }), { status: 403 }));
    const r = await handle(post(disc), deps);
    const text = await r.text();
    expect(r.status).toBe(502);
    expect(JSON.parse(text)).toEqual({ error: "upstream_denied" });
    expect(text).not.toContain(KEY);
    expect(JSON.stringify(logs)).not.toContain(KEY);
    expect(errors).toEqual(["search:text_search_enterprise_atmosphere"]);
  });
  it("cuota de Google (429) → 503 upstream_quota; caída o timeout → 502 upstream_error", async () => {
    expect(await (await handle(post(disc), mk({}, () => new Response("{}", { status: 429 })).deps)).json()).toEqual({ error: "upstream_quota" });
    const boom = mk({ fetch: (async () => { throw new TypeError("network down " + KEY); }) as unknown as typeof fetch });
    const r = await handle(post(disc), boom.deps);
    expect(r.status).toBe(502);
    expect(await r.text()).not.toContain(KEY);
    expect(JSON.stringify(boom.logs)).not.toContain(KEY);
  });
  it("los registros no contienen IP, texto de búsqueda ni coordenadas", async () => {
    const { deps, logs } = mk();
    await handle(post({ action: "name", lang: "es", lat: 41.123456, lng: 2.654321, text: "Panadería Secreta" }), deps);
    const s = JSON.stringify(logs);
    expect(s).not.toMatch(/203\.0\.113|Secreta|41\.12|2\.65/);
  });
  it("foto: devuelve solo la URL temporal de googleusercontent y rechaza cualquier otra", async () => {
    const good = mk({}, () => new Response(JSON.stringify({ name: "x", photoUri: "https://lh3.googleusercontent.com/a-/abc=s400" }), { status: 200 }));
    const r = await handle(post({ action: "photo", name: PHOTO, width: 400 }), good.deps);
    expect(await r.json()).toEqual({ photoUri: "https://lh3.googleusercontent.com/a-/abc=s400" });
    expect(good.calls[0].url).toContain("skipHttpRedirect=true");
    const bad = mk({}, () => new Response(JSON.stringify({ photoUri: "https://evil.test/x" }), { status: 200 }));
    expect((await handle(post({ action: "photo", name: PHOTO, width: 400 }), bad.deps)).status).toBe(502);
  });
});

describe("handle: límites de ritmo y de consumo", () => {
  it("límite por minuto del actor: la 4.ª petición recibe 429 y no llega a Google", async () => {
    const m = mk();
    for (let i = 0; i < 3; i++) expect((await handle(post(disc), m.deps)).status).toBe(200);
    const r = await handle(post(disc), m.deps);
    expect(r.status).toBe(429); expect(r.headers.get("retry-after")).toBe("60");
    expect(m.calls).toHaveLength(3);
  });
  it("el actor sale del servidor: cambiar cabeceras propias del cliente no da cuota nueva… pero otra IP sí es otro actor", async () => {
    const m = mk();
    for (let i = 0; i < 3; i++) await handle(post(disc, { "x-client-id": `fake-${i}`, "x-session": `s${i}` }), m.deps);
    expect((await handle(post(disc, { "x-client-id": "otro" }), m.deps)).status).toBe(429);
    expect((await handle(post(disc, { "x-forwarded-for": "198.51.100.7" }), m.deps)).status).toBe(200);
  });
  it("el cuerpo no puede traer un identificador que cambie el actor", async () => {
    const m = mk();
    for (let i = 0; i < 3; i++) await handle(post({ ...disc, userId: `u${i}`, actor: `a${i}` }), m.deps);
    expect((await handle(post({ ...disc, userId: "nuevo" }), m.deps)).status).toBe(429);
  });
  it("límite global por minuto", async () => {
    const m = mk({ env: { googleKey: KEY, rateSalt: "s", allowedOrigins: [ORIGIN], perMinute: 99, perDay: 99, globalPerMinute: 2 } });
    await handle(post(disc, { "x-forwarded-for": "1.1.1.1" }), m.deps); await handle(post(disc, { "x-forwarded-for": "2.2.2.2" }), m.deps);
    expect((await handle(post(disc, { "x-forwarded-for": "3.3.3.3" }), m.deps)).status).toBe(429);
  });
  it.each([["daily_limit", "budget_daily"], ["monthly_limit", "budget_monthly"], ["disabled", "disabled"]] as const)("cupo agotado (%s) → 503 %s sin llamar a Google", async (why, code) => {
    const m = mk({ consume: async () => why });
    const r = await handle(post(disc), m.deps);
    expect(r.status).toBe(503); expect(await r.json()).toEqual({ error: code });
    expect(m.calls).toHaveLength(0);
  });
  it("una petición válida reserva cupo con su operación y SKU", async () => {
    const m = mk();
    await handle(post(disc), m.deps);
    await handle(post({ action: "photo_ref", placeId: PID }), m.deps);
    expect(m.used).toEqual({ "search:text_search_enterprise_atmosphere": 1, "details:details_essentials_ids_only": 1 });
  });
  it("si la reserva de cupo falla (base de datos caída), no se llama a Google", async () => {
    const m = mk({ consume: vi.fn().mockRejectedValue(new Error("db down")) });
    await expect(handle(post(disc), m.deps)).rejects.toThrow();
    expect(m.calls).toHaveLength(0);
  });
});

describe("coherencia con el estimador de costes", () => {
  it("todos los SKU que puede emitir la función tienen precio en src/costs.ts", () => {
    const src = readFileSync(new URL("./handler.ts", import.meta.url), "utf8");
    const used = [...src.matchAll(/sku: "([a-z_]+)"/g)].map(m => m[1]);
    expect(used.length).toBeGreaterThanOrEqual(7);
    for (const s of used) expect(SKUS[s], s).toBeDefined();
  });
});
