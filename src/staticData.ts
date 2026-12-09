import type { Restaurant, SafetyLevel } from "./types";

// Archivos generados en el despliegue por scripts/fetch-osm.mjs (cuadrículas de 5°)
interface IndexFile {
  generated: string;
  tile: number;
  total: number;
  complete?: boolean;
  regions?: [number, number, number, number][]; // zonas descargadas [sur, oeste, norte, este]
  tiles: Record<string, number>;
}
type Row = [string, number, number, string, number, string, string, string, string];
interface TileFile {
  t: string;
  d: Row[];
}

const TYPES: Record<string, string> = { n: "node", w: "way", r: "relation" };

let indexPromise: Promise<IndexFile | null> | null = null;
const files = new Map<string, Promise<TileFile | null>>();

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function distM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000, rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function toRestaurant(r: Row): Restaurant {
  const ref = r[0];
  return {
    id: `osm-${TYPES[ref[0]]}-${ref.slice(1)}`,
    name: r[3],
    city: r[6],
    address: r[7] || "Dirección no disponible",
    lat: r[1],
    lng: r[2],
    cuisine: r[5],
    level: r[4] as SafetyLevel,
    verified: false,
    notes: r[8],
    source: "osm",
    sourceUrl: `https://www.openstreetmap.org/${TYPES[ref[0]]}/${ref.slice(1)}`,
  };
}

/** Busca en los datos propios. Devuelve null solo si no hay datos descargados (entonces se usa la consulta en vivo). */
export async function searchStatic(lat: number, lng: number, radiusM: number): Promise<Restaurant[] | null> {
  indexPromise ??= getJson<IndexFile>("./data/gf/index.json");
  const index = await indexPromise;
  if (!index || !index.tiles) return null; // sin datos (o formato antiguo): consulta en vivo

  // Fuera de las zonas descargadas no hay datos propios: consulta en vivo.
  if (index.regions && !index.regions.some(([s, w, n, e]) => lat >= s && lat <= n && lng >= w && lng <= e)) return null;

  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  const T = index.tile;
  const keys: string[] = [];
  for (let i = Math.floor((lat - dLat) / T); i <= Math.floor((lat + dLat) / T); i++) {
    for (let j = Math.floor((lng - dLng) / T); j <= Math.floor((lng + dLng) / T); j++) {
      const key = `${i}_${j}`;
      if (index.tiles[key]) keys.push(key);
    }
  }

  const loaded = await Promise.all(
    keys.map(key => {
      if (!files.has(key)) files.set(key, getJson<TileFile>(`./data/gf/${key}.json`));
      return files.get(key)!;
    }),
  );
  if (loaded.some(f => f === null)) return null; // una cuadrícula no cargó: mejor consulta en vivo

  const out: { r: Restaurant; d: number }[] = [];
  for (const file of loaded as TileFile[]) {
    for (const row of file.d) {
      const d = distM(lat, lng, row[1], row[2]);
      if (d <= radiusM) out.push({ r: toRestaurant(row), d });
    }
  }
  return out.sort((a, b) => a.d - b.d).map(x => x.r);
}
