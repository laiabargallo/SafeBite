import type { Restaurant } from "./types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./config", () => ({ SUPABASE_URL: "", SUPABASE_KEY: "", GOOGLE_PLACES_KEY: "test-key-not-real" }));
const { discoverGoogle, fetchPhoto, knownPlaceId, proposalFrom } = await import("./google");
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
  off += 0.5;
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() });
});
afterEach(() => vi.unstubAllGlobals());

describe("discoverGoogle: coste y coincidencias", () => {
  it("hace exactamente 3 búsquedas (1 por consulta) y no más; repetir la zona usa la caché", async () => {
    const list = [gp("ChIJaaaaaaaaaa", "Sin Gluten Bar", "Carrer Nou 1, Barcelona", 500)];
    serve(list);
    const lat = LAT(), ids = (r: Awaited<ReturnType<typeof discoverGoogle>>) => r.found.map(f => f.gid);
    const a = await discoverGoogle(lat, LNG, 5000, "es", []);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const b = await discoverGoogle(lat, LNG, 5000, "es", []);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(ids(b)).toEqual(ids(a));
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
    fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes("searchText")
      ? { places: [{ id: "ChIJcosa0000001", displayName: { text: "La Cosa Nostra" }, formattedAddress: "Carrer Major 3, Barcelona", location: at(5) }] }
      : {}), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchPhoto(known({ id: "cloud-2" }), "es");
    expect(localStorage.getItem("safebite:gpid:cloud-2")).toBe("ChIJcosa0000001");
  });
});
