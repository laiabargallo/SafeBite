// Descarga de OpenStreetMap los locales con diet:gluten_free (yes|only), país por país,
// y los guarda en public/data/gf/<PAÍS>.json (+ index.json). Se ejecuta en el despliegue.
import { mkdir, writeFile, rm } from "node:fs/promises";

const COUNTRIES = ["ES", "FR", "PT", "IT", "DE", "GB", "IE", "AD", "NL", "BE", "CH", "AT", "US", "CA", "MX", "AR"];
const MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
];
const FOOD = new Set(["restaurant", "cafe", "fast_food", "bar", "pub", "ice_cream", "biergarten", "food_court"]);
const OUT = "public/data/gf";
const UA = "SafeBite-data-build/1.0 (https://github.com/laiabargallo/SafeBite)";
const sleep = ms => new Promise(r => setTimeout(r, ms));

const query = cc => `[out:json][timeout:300];
area["ISO3166-1"="${cc}"]["admin_level"="2"]->.a;
(
  nwr["diet:gluten_free"="only"]["amenity"](area.a);
  nwr["diet:gluten_free"="yes"]["amenity"](area.a);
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

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const generated = new Date().toISOString();
const index = [];

for (const cc of COUNTRIES) {
  try {
    console.log(`[${cc}] consultando…`);
    const rows = (await overpass(query(cc))).map(toRow).filter(Boolean);
    if (rows.length === 0) { console.log(`[${cc}] 0 locales, se omite`); continue; }
    const lats = rows.map(r => r[1]), lngs = rows.map(r => r[2]);
    const b = [Math.min(...lats), Math.min(...lngs), Math.max(...lats), Math.max(...lngs)];
    await writeFile(`${OUT}/${cc}.json`, JSON.stringify({ c: cc, t: generated, d: rows }));
    index.push({ c: cc, n: rows.length, b });
    console.log(`[${cc}] ${rows.length} locales (${rows.filter(r => r[4] === 3).length} 100% sin gluten)`);
  } catch (e) {
    console.error(`[${cc}] FALLÓ: ${e.message}`);
  }
  await sleep(8000); // cortesía con el servidor público
}

if (index.length === 0) {
  await rm(OUT, { recursive: true, force: true });
  console.error("Ningún país descargado.");
  process.exit(1);
}
await writeFile(`${OUT}/index.json`, JSON.stringify({ generated, countries: index }));
console.log(`Listo: ${index.length}/${COUNTRIES.length} países.`);
if (index.length < COUNTRIES.length) process.exit(2);
