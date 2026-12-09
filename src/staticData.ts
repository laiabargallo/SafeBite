import type { Restaurant, SafetyLevel } from "./types";

// Archivos generados en el despliegue por scripts/fetch-osm.mjs
interface IndexFile {
  generated: string;
  countries: { c: string; n: number; b: [number, number, number, number] }[];
}
type Row = [string, number, number, string, number, string, string, string, string];
interface CountryFile {
  c: string;
  t: string;
  d: Row[];
}

const PAD_DEG = 0.5; // margen alrededor del recuadro de cada país (zonas fronterizas)
const TYPES: Record<string, string> = { n: "node", w: "way", r: "relation" };

let indexPromise: Promise<IndexFile | null> | null = null;
const files = new Map<string, Promise<CountryFile | null>>();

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

/** Busca en los datos propios. Devuelve null si no hay datos de esa zona (entonces se usa la consulta en vivo). */
export async function searchStatic(lat: number, lng: number, radiusM: number): Promise<Restaurant[] | null> {
  indexPromise ??= getJson<IndexFile>("./data/gf/index.json");
  const index = await indexPromise;
  if (!index) return null;

  const near = index.countries.filter(
    ({ b }) => lat >= b[0] - PAD_DEG && lat <= b[2] + PAD_DEG && lng >= b[1] - PAD_DEG && lng <= b[3] + PAD_DEG,
  );
  if (near.length === 0) return null;

  const loaded = await Promise.all(
    near.map(({ c }) => {
      if (!files.has(c)) files.set(c, getJson<CountryFile>(`./data/gf/${c}.json`));
      return files.get(c)!;
    }),
  );
  if (loaded.some(f => f === null)) return null; // algún archivo no cargó: mejor consulta en vivo

  const seen = new Set<string>();
  const out: { r: Restaurant; d: number }[] = [];
  for (const file of loaded as CountryFile[]) {
    for (const row of file.d) {
      if (seen.has(row[0])) continue;
      const d = distM(lat, lng, row[1], row[2]);
      if (d <= radiusM) {
        seen.add(row[0]);
        out.push({ r: toRestaurant(row), d });
      }
    }
  }
  return out.sort((a, b) => a.d - b.d).map(x => x.r);
}
