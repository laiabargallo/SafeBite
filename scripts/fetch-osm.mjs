// Descarga de OpenStreetMap los locales con diet:gluten_free (yes|only) de todo el mundo
// y los guarda en cuadrículas de 5° en public/data/gf/<lat>_<lng>.json (+ index.json).
// Se ejecuta en el despliegue. index.json indica qué regiones se descargaron (regions) y si todas (complete).
import { mkdir, writeFile, rm, rename } from "node:fs/promises";

// Todo el mundo en rectángulos grandes (consulta barata: etiqueta exacta + bbox).
// Se solapan un poco; los duplicados se eliminan por referencia de OSM.
const REGIONS = {
  "Iberia y sur de Francia": [34, -25, 46, 5],
  "Reino Unido, Irlanda y noroeste de Francia": [46, -25, 60, 5],
  "Italia, Alemania y centro de Europa": [34, 5, 60, 15],
  "Escandinavia": [58, -25, 72, 15],
  "Europa este y Oriente Medio": [12, 15, 72, 60],
  "África": [-36, -20, 34, 52],
  "Asia y Oceanía": [-50, 60, 60, 180],
  "Norteamérica": [5, -170, 72, -50],
  "Sudamérica": [-56, -92, 12, -30],
};
const TILE = 5; // grados por cuadrícula
const MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
];
const FOOD = new Set(["restaurant", "cafe", "fast_food", "bar", "pub", "ice_cream", "biergarten", "food_court"]);
const OUT = "public/data/gf";
const TMP = "public/data/.gf-tmp";
const UA = "SafeBite-data-build/1.0 (https://github.com/laiabargallo/SafeBite)";
const SCALE = Number(process.env.DELAY_SCALE ?? 1); // solo para pruebas
const sleep = ms => new Promise(r => setTimeout(r, ms * SCALE));

const query = ([s, w, n, e]) => `[out:json][timeout:300];
(
  nwr["diet:gluten_free"="only"]["amenity"](${s},${w},${n},${e});
  nwr["diet:gluten_free"="yes"]["amenity"](${s},${w},${n},${e});
);
out center tags;`;

async function overpass(q) {
  const errors = [];
  for (const url of MIRRORS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ data: q }),
        signal: AbortSignal.timeout(340_000),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}`);
      const json = JSON.parse(text);
      if (!json.elements) throw new Error(`sin elements: ${text.slice(0, 120)}`);
      if (json.remark && /error|timed out/i.test(json.remark)) throw new Error(json.remark);
      return json.elements;
    } catch (e) {
      errors.push(`${new URL(url).host}: ${e.message}`);
    }
  }
  throw new Error(errors.join(" | "));
}

function toRow(el) {
  const t = el.tags ?? {};
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (lat == null || lng == null || !t.name || !FOOD.has(t.amenity)) return null;
  const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
  return [
    el.type[0] + el.id,
    +lat.toFixed(5),
    +lng.toFixed(5),
    t.name,
    t["diet:gluten_free"] === "only" ? 3 : 1,
    (t.cuisine ?? t.amenity ?? "").replace(/[_;]/g, " "),
    t["addr:city"] ?? "",
    street,
    t["diet:gluten_free:note"] ?? t.description ?? "",
  ];
}

await rm(TMP, { recursive: true, force: true });
await mkdir(TMP, { recursive: true });
const generated = new Date().toISOString();
const rowsByRef = new Map();
let failed = 0;
const covered = [];

for (const [name, bbox] of Object.entries(REGIONS)) {
  let ok = false;
  for (let attempt = 1; attempt <= 4 && !ok; attempt++) {
    try {
      console.log(`[${name}] consultando (intento ${attempt})…`);
      const elements = await overpass(query(bbox));
      let n = 0;
      for (const el of elements) {
        const row = toRow(el);
        if (row && !rowsByRef.has(row[0])) { rowsByRef.set(row[0], row); n++; }
      }
      console.log(`[${name}] ${n} locales nuevos`);
      ok = true;
      covered.push(bbox);
    } catch (e) {
      console.error(`[${name}] intento ${attempt} FALLÓ: ${e.message.replace(/\s+/g, " ").slice(0, 400)}`);
      await sleep(45_000 * attempt);
    }
  }
  if (!ok) failed++;
  await sleep(10_000); // cortesía con el servidor público
}

if (covered.length === 0) {
  await rm(TMP, { recursive: true, force: true });
  console.error("Ninguna región descargada: no se publica nada.");
  process.exit(1);
}
if (failed > 0) console.error(`${failed} región(es) sin descargar: la app usará la consulta en vivo en esas zonas.`);

const tiles = new Map();
for (const row of rowsByRef.values()) {
  const key = `${Math.floor(row[1] / TILE)}_${Math.floor(row[2] / TILE)}`;
  if (!tiles.has(key)) tiles.set(key, []);
  tiles.get(key).push(row);
}
const counts = {};
for (const [key, rows] of tiles) {
  await writeFile(`${TMP}/${key}.json`, JSON.stringify({ t: generated, d: rows }));
  counts[key] = rows.length;
}
await writeFile(`${TMP}/index.json`, JSON.stringify({ generated, tile: TILE, total: rowsByRef.size, complete: failed === 0, regions: covered, tiles: counts }));
await rm(OUT, { recursive: true, force: true });
await mkdir("public/data", { recursive: true });
await rename(TMP, OUT);
console.log(`Listo: ${rowsByRef.size} locales en ${tiles.size} cuadrículas.`);
