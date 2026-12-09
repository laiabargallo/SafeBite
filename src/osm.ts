import type { Restaurant, SafetyLevel } from "./types";

const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export function buildQuery(lat: number, lng: number, radiusM: number): string {
  // Coincidencias exactas de etiqueta (más rápidas que una expresión regular).
  // El tipo de local (restaurante, bar…) se filtra después, en el navegador.
  return `[out:json][timeout:50];
(
  nwr["diet:gluten_free"="only"]["amenity"](around:${radiusM},${lat},${lng});
  nwr["diet:gluten_free"="yes"]["amenity"](around:${radiusM},${lat},${lng});
);
out center tags 300;`;
}

const FOOD_AMENITIES = new Set(["restaurant", "cafe", "fast_food", "bar", "pub", "ice_cream", "biergarten", "food_court"]);

// diet:gluten_free=only -> 100% sin gluten (3). =yes -> tiene opciones (1).
// OSM no distingue "protocolo" (2): eso lo aportará la verificación de la comunidad.
export function parseElements(elements: OsmElement[]): Restaurant[] {
  const out: Restaurant[] = [];
  for (const el of elements) {
    const t = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (lat == null || lng == null || !t.name || !FOOD_AMENITIES.has(t.amenity)) continue;
    const level: SafetyLevel = t["diet:gluten_free"] === "only" ? 3 : 1;
    const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
    out.push({
      id: `osm-${el.type}-${el.id}`,
      name: t.name,
      city: t["addr:city"] ?? "",
      address: street || "Dirección no disponible",
      lat,
      lng,
      cuisine: (t.cuisine ?? t.amenity ?? "").replace(/[_;]/g, " "),
      level,
      verified: false,
      notes: t["diet:gluten_free:note"] ?? t.description ?? "",
      source: "osm",
      sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    });
  }
  return out;
}

const TIMEOUT_MS = 55000;
const CACHE_HOURS = 24;

function cacheKey(lat: number, lng: number, radiusM: number) {
  return `safebite:osm:${lat.toFixed(2)}:${lng.toFixed(2)}:${radiusM}`;
}

function readCache(key: string): Restaurant[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { t, data } = JSON.parse(raw) as { t: number; data: Restaurant[] };
    return Date.now() - t < CACHE_HOURS * 3600_000 ? data : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, data: Restaurant[]) {
  try {
    localStorage.setItem(key, JSON.stringify({ t: Date.now(), data }));
  } catch {
    /* sin espacio o sin almacenamiento: no pasa nada */
  }
}

// Pregunta a todos los servidores a la vez y se queda con el primero que responda bien.
export async function searchGlutenFree(lat: number, lng: number, radiusM: number): Promise<Restaurant[]> {
  const key = cacheKey(lat, lng, radiusM);
  const cached = readCache(key);
  if (cached) return cached;
  const body = new URLSearchParams({ data: buildQuery(lat, lng, radiusM) });
  const controllers = ENDPOINTS.map(() => new AbortController());
  const attempts = ENDPOINTS.map(async (url, i) => {
    const timer = setTimeout(() => controllers[i].abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { method: "POST", body, signal: controllers[i].signal });
      if (!res.ok) throw new Error(`${new URL(url).host}: HTTP ${res.status}`);
      const json = (await res.json()) as { elements: OsmElement[] };
      return parseElements(json.elements);
    } catch (e) {
      const host = new URL(url).host;
      throw new Error(e instanceof DOMException && e.name === "AbortError" ? `${host}: sin respuesta en ${TIMEOUT_MS / 1000}s` : e instanceof Error && e.message.startsWith(host) ? e.message : `${host}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      clearTimeout(timer);
    }
  });
  try {
    const result = await Promise.any(attempts);
    controllers.forEach(c => c.abort());
    writeCache(key, result);
    return result;
  } catch (e) {
    const errs = e instanceof AggregateError ? e.errors.map(x => "• " + (x as Error).message).join("\n") : String(e);
    throw new Error(`Ningún servidor de OpenStreetMap respondió:\n${errs}\nPrueba de nuevo en un momento.`);
  }
}
