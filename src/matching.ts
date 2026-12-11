// Detección CONSERVADORA de duplicados. Código puro (sin red ni DOM).
//
// Reglas:
//  · Un identificador inequívoco (Google Place ID) manda: igual → mismo local; distinto → locales distintos.
//  · Sin identificador se combinan nombre, dirección y distancia. La cercanía por sí sola NUNCA justifica una fusión.
//  · Ante la duda el veredicto es "possible": se conservan separados (y se avisa), jamás se fusionan.
//  · Fusionar solo sirve para atribuir una señal de Google a un local ya conocido; nunca mezcla niveles ni evidencias.

export interface PlaceRef { id?: string; googlePlaceId?: string; name: string; address?: string; lat: number; lng: number }
export type Verdict = "same" | "possible" | "different";
export type AddressMatch = "same" | "different" | "unknown";
export interface MatchResult { verdict: Verdict; reason: string; distance: number; nameSimilarity: number; address: AddressMatch }

/** Distancia máxima a la que se considera siquiera un candidato a duplicado. */
export const MAX_DISTANCE_M = 120;
/** Mismo nombre exacto y sin dirección en uno de los dos: solo se fusionan si están así de cerca. */
export const EXACT_NAME_NO_ADDRESS_M = 30;
/** Nombre muy parecido y misma dirección (calle y número): distancia máxima. */
export const SAME_ADDRESS_M = 80;

export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000, rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Palabras que no distinguen un local de otro (artículos, «restaurante», «bar»…). No incluye tipos de cocina: «pizzeria», «sushi»… sí distinguen.
const NAME_STOP = new Set(["el", "la", "los", "las", "l", "de", "del", "dels", "d", "y", "i", "e", "and", "the", "les", "le", "du", "des", "restaurant", "restaurante", "restaurants", "bar", "cafe", "cafeteria", "taverna", "bodega"]);
const STREET_TYPES = new Set(["carrer", "calle", "c", "cl", "av", "avda", "avenida", "avinguda", "passeig", "paseo", "plaza", "placa", "pl", "plz", "ronda", "camino", "cami", "travessera", "travesia", "rue", "avenue", "street", "st", "road", "rd", "via", "viale", "piazza", "boulevard", "bulevar", "gran"]);

const words = (s: string) => fold(s).replace(/['’`]/g, " ").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
export const nameTokens = (name: string) => words(name).filter(w => !NAME_STOP.has(w));

function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// Dos palabras largas con una sola letra de diferencia cuentan como la misma (erratas, «Nostra»/«Nostre»).
const sameWord = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 6 && lev(a, b) <= 1);

function dice(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const used = new Set<number>();
  let inter = 0;
  for (const x of a) {
    const i = b.findIndex((y, k) => !used.has(k) && sameWord(x, y));
    if (i >= 0) { used.add(i); inter++; }
  }
  return (2 * inter) / (a.length + b.length);
}

// Descriptores de tipo de local («Pizzeria X» = «X»): se ignoran en la segunda comparación, nunca en solitario.
const DESCRIPTORS = new Set(["pizzeria", "pizza", "trattoria", "osteria", "grill", "braseria", "marisqueria", "hamburgueseria", "cerveceria", "pizzerias"]);
const coreTokens = (name: string) => nameTokens(name).filter(w => !DESCRIPTORS.has(w));
export const nameSimilarity = (a: string, b: string) => Math.max(dice(nameTokens(a), nameTokens(b)), dice(coreTokens(a), coreTokens(b)));

export interface ParsedAddress { street: string[]; number?: string }
export function parseAddress(raw?: string): ParsedAddress | null {
  if (!raw?.trim()) return null;
  const parts = raw.split(",").map(s => s.trim()).filter(Boolean);
  let first = parts[0] ?? "";
  let number: string | undefined;
  const tail = first.match(/^(.*?)[\s]+(\d{1,4}[a-z]?)$/i); // «Carrer Major 3»
  if (tail) { first = tail[1]; number = tail[2].toLowerCase(); }
  else if (parts[1] && /^\d{1,4}[a-z]?(?:-\d+)?$/i.test(parts[1])) number = parts[1].toLowerCase(); // «Carrer Major, 3»
  let street = words(first).filter(w => !STREET_TYPES.has(w) && !NAME_STOP.has(w));
  if (!street.length) { const w = words(first); street = w.length > 1 ? w.slice(1) : w; } // «Carrer Gran»: «gran» es aquí el nombre de la calle
  return street.length ? { street, number } : null;
}

export function compareAddress(a?: string, b?: string): AddressMatch {
  const pa = parseAddress(a), pb = parseAddress(b);
  if (!pa || !pb) return "unknown";
  if (dice(pa.street, pb.street) < 0.5) return "different";
  if (pa.number && pb.number) return pa.number === pb.number ? "same" : "different";
  return "unknown"; // misma calle pero falta el número en uno de los dos
}

export function matchPlaces(a: PlaceRef, b: PlaceRef): MatchResult {
  const distance = distanceM(a.lat, a.lng, b.lat, b.lng);
  const nameSim = nameSimilarity(a.name, b.name);
  const base = { distance, nameSimilarity: nameSim };
  if (a.googlePlaceId && b.googlePlaceId) {
    return a.googlePlaceId === b.googlePlaceId
      ? { ...base, verdict: "same", reason: "place-id", address: "same" }
      : { ...base, verdict: "different", reason: "place-id-differs", address: "unknown" };
  }
  if (distance > MAX_DISTANCE_M) return { ...base, verdict: "different", reason: "far", address: "unknown" };
  const address = compareAddress(a.address, b.address);
  if (address === "different") return { ...base, address, verdict: "different", reason: "address" };
  if (nameSim >= 0.99) {
    if (address === "same") return { ...base, address, verdict: "same", reason: "exact-name+address" };
    if (address === "unknown" && distance <= EXACT_NAME_NO_ADDRESS_M) return { ...base, address, verdict: "same", reason: "exact-name+very-close" };
    return { ...base, address, verdict: "possible", reason: "exact-name-unconfirmed" };
  }
  if (nameSim >= 0.66 && address === "same" && distance <= SAME_ADDRESS_M) return { ...base, address, verdict: "same", reason: "similar-name+address" };
  if (nameSim >= 0.5) return { ...base, address, verdict: "possible", reason: "similar-name" };
  return { ...base, address, verdict: "different", reason: "name" };
}

export interface BestMatch<T extends PlaceRef> { same?: T; possible?: T }
/** Busca entre locales conocidos. Solo hay «same» si es INEQUÍVOCO: si dos conocidos encajan, se trata como duda (sin fusionar). */
export function findMatch<T extends PlaceRef>(candidate: PlaceRef, known: T[]): BestMatch<T> {
  const sames: { k: T; r: MatchResult }[] = [], possibles: { k: T; r: MatchResult }[] = [];
  for (const k of known) {
    const r = matchPlaces(candidate, k);
    if (r.verdict === "same") sames.push({ k, r });
    else if (r.verdict === "possible") possibles.push({ k, r });
  }
  const byDistance = (x: { r: MatchResult }, y: { r: MatchResult }) => x.r.distance - y.r.distance;
  if (sames.length === 1) return { same: sames[0].k };
  const doubtful = [...sames, ...possibles].sort(byDistance);
  return doubtful.length ? { possible: doubtful[0].k } : {};
}

/** Parejas de posibles duplicados dentro de una lista (para el panel de moderación). Solo avisa: nunca fusiona. */
export function findDuplicatePairs<T extends PlaceRef>(list: T[]): { a: T; b: T; result: MatchResult }[] {
  const out: { a: T; b: T; result: MatchResult }[] = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const result = matchPlaces(list[i], list[j]);
    if (result.verdict !== "different") out.push({ a: list[i], b: list[j], result });
  }
  return out;
}
