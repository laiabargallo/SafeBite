import type { Restaurant } from "./types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./config", () => ({ SUPABASE_URL: "", SUPABASE_KEY: "", GOOGLE_MAPS_KEY: "", PLACES_PROXY_URL: "https://proxy.test/google-places", PHOTO_LIMIT: 2 }));
const { discoverGoogle, fetchPhoto, knownPlaceId, proposalFrom, resolvePhoto, autocomplete, placeById, searchByName, GoogleError, googleErrorKey, _resetGoogleForTests } = await import("./google");
const { classifyCandidate, googleState } = await import("./classification");


const LNG = 2.17;
let off = 0; // cada prueba usa una zona distinta para no compartir la caché en memoria
const LAT = () => 40 + off;
const at = (dMeters: number) => ({ latitude: LAT() + dMeters / 111320, longitude: LNG });
const gp = (id: string, name: string, address: string, dM: number, text = "Muy buena opción sin gluten para celíacos") => ({
  id, displayName: { text: name }, formattedAddress: address, location: at(dM), primaryType: "restaurant", types: ["restaurant"],
  reviews: [{ text: { text }, rating: 5, authorAttribution: { displayName: "A" }, relativePublishTimeDescription: "hace un mes" }],
});
const known = (o: Partial<Restaurant> = {}): Restaurant => ({
  id: "cloud-1", name: "La Cosa Nostra", city: "Barcelona", address: "Carrer Major 3", lat: LAT(), lng: LNG, cuisine: "", level: 2, sources: ["community"], notes: "", ...o,
});

let fetchMock: ReturnType<typeof vi.fn>;
function serve(places: unknown[]) {
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ places }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
}
const run = (k: Restaurant[]) => discoverGoogle(LAT(), LNG, 5000, "es", k);

beforeEach(() => {
  _resetGoogleForTests();
  off += 0.5;
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() });
});
afterEach(() => vi.unstubAllGlobals());

describe("discoverGoogle: coste y coincidencias", () => {
  it("por defecto hace UNA sola petición (antes eran hasta 9); repetir la zona no repite peticiones", async () => {
    const list = [gp("ChIJaaaaaaaaaa", "Sin Gluten Bar", "Carrer Nou 1, Barcelona", 500)];
    serve(list);
    const lat = LAT(), ids = (r: Awaited<ReturnType<typeof discoverGoogle>>) => r.found.map(f => f.gid);
    const a = await discoverGoogle(lat, LNG, 5000, "es", []);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const b = await discoverGoogle(lat, LNG, 5000, "es", []);
    // mover el mapa unos metros (misma zona) tampoco repite la consulta
    const c = await discoverGoogle(lat + 0.0004, LNG + 0.0004, 5000, "es", [known()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(ids(b)).toEqual(ids(a)); expect(ids(c).length).toBeGreaterThan(0);
  });
  it("dos búsquedas simultáneas de la misma zona comparten la misma petición", async () => {
    serve([gp("ChIJaaaaaaaaaa", "Sin Gluten Bar", "Carrer Nou 1, Barcelona", 500)]);
    await Promise.all([run([]), run([]), run([])]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("«buscar más» añade como mucho 2 peticiones por pulsación y 6 en total; sin más páginas no pide páginas inexistentes", async () => {
    let n = 0;
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ places: [gp(`ChIJpage${String(n).padStart(6, "0")}`, `Sitio ${n}`, "Carrer X", 200 + n++)], nextPageToken: "tok" + n }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const r0 = await run([]); expect(fetchMock).toHaveBeenCalledTimes(1); expect(r0.more).toBe(true);
    const r1 = await discoverGoogle(LAT(), LNG, 5000, "es", [], { expand: true }); expect(fetchMock).toHaveBeenCalledTimes(3); expect(r1.requests).toBe(3);
    const r2 = await discoverGoogle(LAT(), LNG, 5000, "es", [], { expand: true }); expect(fetchMock).toHaveBeenCalledTimes(5);
    const r3 = await discoverGoogle(LAT(), LNG, 5000, "es", [], { expand: true }); expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(r2.more).toBe(true); expect(r3.more).toBe(false);
    await discoverGoogle(LAT(), LNG, 5000, "es", [], { expand: true });
    expect(fetchMock).toHaveBeenCalledTimes(6); // tope
  });
  it("sin páginas siguientes: «buscar más» solo hace las consultas 2 y 3, y después no queda nada", async () => {
    serve([gp("ChIJaaaaaaaaaa", "Sin Gluten Bar", "Carrer Nou 1, Barcelona", 500)]);
    await run([]);
    const r = await discoverGoogle(LAT(), LNG, 5000, "es", [], { expand: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(r.more).toBe(false);
  });
  it("las peticiones van al proxy con una acción cerrada y SIN clave de Google; la posición se aproxima", async () => {
    serve([]);
    await discoverGoogle(41.387412, 2.168593, 5000, "ca", []);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://proxy.test/google-places");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ action: "discover", lang: "ca", query: 0, lat: 41.387, lng: 2.169 });
    expect(JSON.stringify(init)).not.toMatch(/key|goog-api|fieldmask/i);
    expect(Object.keys(body).sort()).toEqual(["action", "lang", "lat", "lng", "query", "radiusM"]);
  });
  it("solo las primeras PHOTO_LIMIT (2) miniaturas se mantienen: el resto no pide foto", async () => {
    const ph = { photos: [{ name: "places/ChIJxxxxxxxxxx/photos/AbCdEfGhIjKlMn", authorAttributions: [{ displayName: "Ana" }] }] };
    serve([1, 2, 3, 4].map(i => ({ ...gp(`ChIJphoto00000${i}`, `Foto ${i}`, `Carrer ${i}`, 100 * i), ...ph })));
    const r = await run([]);
    expect(r.found.map(f => Boolean(f.photo))).toEqual([true, true, false, false]);
  });

  it("mismo place_id que un local conocido: se asocia la señal aunque nombre y posición difieran", async () => {
    serve([gp("ChIJknown00001", "Cosa Nostra Pizzería", "Otra dirección 9", 90)]);
    const k = known({ googlePlaceId: "ChIJknown00001" });
    const r = await run([k]);
    expect(Object.keys(r.matched)).toEqual(["cloud-1"]);
    expect(r.found).toHaveLength(0);
  });

  it("sitios cercanos con nombres distintos NO se fusionan (la proximidad sola no basta)", async () => {
    serve([gp("ChIJnapoli0001", "Pizzería Napoli", "Carrer Major 3, Barcelona", 15)]);
    const r = await run([known()]);
    expect(r.matched).toEqual({});
    expect(r.found.map(f => f.name)).toEqual(["Pizzería Napoli"]);
    expect(r.found[0].possibleDuplicateOf).toBeUndefined();
  });

  it("sucursal de una cadena en otra dirección: se mantiene aparte y sin aviso", async () => {
    serve([gp("ChIJcosa000002", "La Cosa Nostra", "Carrer Gran 90, Barcelona", 70)]);
    const r = await run([known({ address: "Carrer Major 3" })]);
    expect(r.matched).toEqual({});
    expect(r.found).toHaveLength(1);
    expect(r.found[0].possibleDuplicateOf).toBeUndefined();
  });

  it("duplicado real (mismo nombre y dirección, sin place_id conocido): la señal se asocia al local existente", async () => {
    serve([gp("ChIJcosa000003", "La Cosa Nostra", "Carrer Major 3, 08001 Barcelona, España", 8)]);
    const r = await run([known()]);
    expect(Object.keys(r.matched)).toEqual(["cloud-1"]);
    expect(r.found).toHaveLength(0);
  });

  it("nombre parecido sin dirección comparable: queda aparte con aviso de posible duplicado, sin fusionar", async () => {
    serve([gp("ChIJcosa000004", "Cosa Nostra", "", 40)]);
    const r = await run([known({ address: "" })]);
    expect(r.matched).toEqual({});
    expect(r.found).toHaveLength(1);
    expect(r.found[0].possibleDuplicateOf).toBe("La Cosa Nostra");
  });

  it("ningún candidato de Google recibe nivel ni verificación; la señal solo distingue «con menciones» de «sin evidencia»", async () => {
    serve([
      gp("ChIJmention0001", "Con Menciones", "Carrer A 1", 300),
      gp("ChIJnomention01", "Solo Aparece Gluten", "Carrer B 2", 400, "Muy rico todo, volveremos"),
    ]);
    const r = await run([]);
    expect(r.found.length).toBeGreaterThan(0);
    for (const c of r.found) {
      const k = classifyCandidate(c);
      expect(k.level).toBe(0);
      expect(k.trust).not.toBe("verified");
    }
    const states = Object.fromEntries(r.found.map(c => [c.name, googleState(c)]));
    expect(states["Con Menciones"]).toBe("mentions");
    expect(states["Solo Aparece Gluten"]).toBe("none");
  });
});

describe("place_id y propuestas", () => {
  it("knownPlaceId prefiere el del local y, si no, el guardado en el navegador", () => {
    expect(knownPlaceId({ id: "a", googlePlaceId: "X" })).toBe("X");
    localStorage.setItem("safebite:gpid:b", "Y");
    expect(knownPlaceId({ id: "b" })).toBe("Y");
    expect(knownPlaceId({ id: "c" })).toBeUndefined();
  });
  it("la propuesta desde Google lleva el place_id, nivel 0 y ninguna coordenada de Google", () => {
    const p = proposalFrom({ name: "X", address: "Carrer Major 3, 08001 Barcelona, España", gid: "ChIJabcdefghijk" }, "es");
    expect(p).toMatchObject({ level: 0, googlePlaceId: "ChIJabcdefghijk", sourceUrl: "" });
    expect(p.lat).toBeUndefined();
  });
});

describe("resolución del place_id de un local conocido", () => {
  it("un sitio cercano con OTRO nombre no se toma por el local (ni se guarda su identificador)", async () => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ places: [{ id: "ChIJotro0000001", displayName: { text: "Pizzería Napoli" }, formattedAddress: "Carrer Major 3, Barcelona", location: at(10) }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const photo = await fetchPhoto(known(), "es");
    expect(photo).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1); // solo la búsqueda; no se piden fotos de otro local
    expect(localStorage.getItem("safebite:gpid:cloud-1")).toBeNull();
  });
  it("con el mismo nombre se acepta y se guarda el identificador", async () => {
    fetchMock = vi.fn(async (_u: string, init: RequestInit) => new Response(JSON.stringify(JSON.parse(String(init.body)).action === "match"
      ? { places: [{ id: "ChIJcosa0000001", displayName: { text: "La Cosa Nostra" }, formattedAddress: "Carrer Major 3, Barcelona", location: at(5) }] }
      : {}), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchPhoto(known({ id: "cloud-2" }), "es");
    expect(localStorage.getItem("safebite:gpid:cloud-2")).toBe("ChIJcosa0000001");
  });
  it("si el local ya tiene place_id NO se hace ninguna búsqueda: solo se piden los nombres de foto (sin coste de detalle)", async () => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ photos: [{ name: "places/ChIJknown00001/photos/AbCdEfGhIjKlMn" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const ph = await fetchPhoto(known({ id: "cloud-3", googlePlaceId: "ChIJknown00001" }), "es");
    expect(ph?.name).toContain("/photos/");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ action: "photo_ref", placeId: "ChIJknown00001" });
  });
});

describe("fotos bajo demanda", () => {
  const NAME = "places/ChIJxxxxxxxxxx/photos/AbCdEfGhIjKlMn";
  it("una foto = una petición aunque se pida muchas veces o a la vez; la URL no lleva clave", async () => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ photoUri: "https://lh3.googleusercontent.com/a/b=s260" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const [a, b] = await Promise.all([resolvePhoto(NAME, 260), resolvePhoto(NAME, 260)]);
    await resolvePhoto(NAME, 260);
    expect(a).toBe(b); expect(a).not.toMatch(/key=/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await resolvePhoto(NAME, 400); // otro tamaño = otra imagen
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("si falla, devuelve null (se muestra la inicial) y no insiste de inmediato", async () => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: "upstream_error" }), { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolvePhoto(NAME, 260)).toBeNull();
    expect(await resolvePhoto(NAME, 260)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("autocompletar y detalles", () => {
  it("la misma entrada en la misma sesión no repite la petición; la posición se aproxima", async () => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ suggestions: [{ placePrediction: { placeId: "ChIJabcdefghij", text: { text: "Bar Pepe, Barcelona" } } }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const a = await autocomplete("Bar Pepe", "tok-12345678", 41.38741, 2.16859, "es");
    const b = await autocomplete("bar pepe ", "tok-12345678", 41.38741, 2.16859, "es");
    expect(b).toEqual(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toMatchObject({ action: "autocomplete", lat: 41.39, lng: 2.17, sessionToken: "tok-12345678" });
  });
  it("un sitio ya consultado no se vuelve a pedir (clic repetido en el mapa)", async () => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "ChIJabcdefghij", displayName: { text: "Bar Pepe" }, location: { latitude: 41.4, longitude: 2.17 } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await placeById("ChIJabcdefghij", "tok-12345678", "es");
    await placeById("ChIJabcdefghij", "tok-87654321", "es");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("la búsqueda por nombre es una sola petición y no pide valoraciones", async () => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ places: [{ id: "ChIJabcdefghij", displayName: { text: "Bar Pepe" }, location: { latitude: 41.4, longitude: 2.17 } }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await searchByName("Bar Pepe", 41.4, 2.17, "es");
    expect(r).toHaveLength(1); expect(r[0]).not.toHaveProperty("rating");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("errores y caída de Google: la app sigue funcionando", () => {
  const fail = (status: number, error: string) => { fetchMock = vi.fn(async () => new Response(JSON.stringify({ error }), { status })); vi.stubGlobal("fetch", fetchMock); };
  it("límite diario del servidor: error claro y NO se vuelve a llamar durante una pausa", async () => {
    fail(503, "budget_daily");
    await expect(run([])).rejects.toMatchObject({ code: "budget_daily" });
    await expect(searchByName("Bar Pepe", 41, 2, "es")).rejects.toMatchObject({ code: "budget_daily" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("429 del limitador: pausa de un minuto", async () => {
    fail(429, "rate_limited");
    await expect(run([])).rejects.toBeInstanceOf(GoogleError);
    await expect(run([])).rejects.toMatchObject({ code: "rate_limited" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("sin red: error «network» sin romper nada; un fallo puntual de Google (502) se puede reintentar", async () => {
    fetchMock = vi.fn(async () => { throw new TypeError("offline"); });
    vi.stubGlobal("fetch", fetchMock);
    await expect(run([])).rejects.toMatchObject({ code: "network" });
    fail(502, "upstream_error");
    await expect(run([])).rejects.toMatchObject({ code: "upstream_error" });
    serve([gp("ChIJaaaaaaaaaa", "Sin Gluten Bar", "Carrer Nou 1, Barcelona", 500)]);
    expect((await run([])).found).toHaveLength(1); // el paso fallido se reintentó
  });
  it("mensajes de interfaz sin códigos internos", () => {
    expect(googleErrorKey(new GoogleError("budget_monthly"))).toBe("g.err.budget");
    expect(googleErrorKey(new GoogleError("rate_limited"))).toBe("g.err.rate_limited");
    expect(googleErrorKey(new GoogleError("disabled"))).toBe("g.err.off");
    expect(googleErrorKey(new GoogleError("upstream_error"))).toBe("g.err.down");
    expect(googleErrorKey(new Error("x"))).toBe("g.err.down");
  });
});
