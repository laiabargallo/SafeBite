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
  return `[out:json][timeout:25];
nwr(around:${radiusM},${lat},${lng})["diet:gluten_free"~"^(yes|only)$"]["amenity"~"^(restaurant|cafe|fast_food|bar|pub|ice_cream|biergarten|food_court)$"];
out center tags 200;`;
}

// diet:gluten_free=only -> 100% sin gluten (3). =yes -> tiene opciones (1).
// OSM no distingue "protocolo" (2): eso lo aportará la verificación de la comunidad.
export function parseElements(elements: OsmElement[]): Restaurant[] {
  const out: Restaurant[] = [];
  for (const el of elements) {
    const t = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (lat == null || lng == null || !t.name) continue;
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
      notes: t["diet:gluten_free:note"] ?? t.description ?? "Dato de OpenStreetMap, sin verificar por SafeBite.",
    });
  }
  return out;
}

export async function searchGlutenFree(lat: number, lng: number, radiusM: number): Promise<Restaurant[]> {
  const body = new URLSearchParams({ data: buildQuery(lat, lng, radiusM) });
  let lastErr: unknown;
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, { method: "POST", body });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { elements: OsmElement[] };
      return parseElements(json.elements);
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(`No se pudo consultar OpenStreetMap (${String(lastErr)})`);
}
