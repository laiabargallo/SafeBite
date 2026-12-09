import { GOOGLE_MAPS_KEY, PHOTO_LIMIT, PLACES_PROXY_URL } from "./config";
import type { Lang } from "./i18n";
import { acceptCandidate, analyzeReview, GLUTEN_RE, mentionsGluten, summarizeReviews, type CautionReason, type GoogleEvidence } from "./classification";
import { findMatch, type PlaceRef } from "./matching";
import type { Restaurant, SafetyLevel } from "./types";

/** Las funciones de Google solo existen si hay un proxy configurado (la clave de Places es privada y vive en el servidor). */
export const googleEnabled = Boolean(PLACES_PROXY_URL);
/** El mapa de Google (Maps JavaScript API, clave pública restringida) es independiente de las consultas de Places. */
export const googleMapsEnabled = Boolean(GOOGLE_MAPS_KEY);

export interface GoogleReview {
  caution?: CautionReason[]; // posible contaminación cruzada, reacción adversa… (testimonio sin verificar)
  author: string;
  authorUri?: string;
  rating?: number;
  when?: string;
  text: string;
}
export interface GoogleInfo {
  name: string;
  mapsUri?: string;
  rating?: number;
  ratingCount?: number;
  summary?: { text: string; disclosure?: string; uri?: string };
  reviews: GoogleReview[];
}

// El análisis de reseñas vive en classification.ts (código puro y probado). Aquí solo se reexporta lo que usa la interfaz.
export { GLUTEN_RE, mentionsGluten };

export interface Photo { name: string; author?: string; authorUri?: string }
const toPhoto = (p: { photos?: PlaceDetails["photos"] }): Photo | undefined => {
  const ph = p.photos?.[0];
  return ph ? { name: ph.name, author: ph.authorAttributions?.[0]?.displayName, authorUri: ph.authorAttributions?.[0]?.uri } : undefined;
};

// ---------------------------------------------------------------------------------------------------------------------
// Comunicación con el proxy (Edge Function). El navegador nunca habla con places.googleapis.com ni conoce la clave de Places.
// ---------------------------------------------------------------------------------------------------------------------
export type GoogleErrorCode =
  | "rate_limited" | "budget_daily" | "budget_monthly" | "disabled" | "not_configured"
  | "upstream_quota" | "upstream_denied" | "upstream_rejected" | "upstream_error" | "invalid" | "network" | "paused";
/** Error de Google/proxy. La interfaz lo traduce a un mensaje y la app sigue funcionando sin las funciones de Google. */
export class GoogleError extends Error {
  code: GoogleErrorCode;
  constructor(code: GoogleErrorCode) { super(code); this.code = code; }
}

const TIMEOUT_MS = 12000;
const PAUSE_MS: Partial<Record<GoogleErrorCode, number>> = { rate_limited: 60_000, budget_daily: 10 * 60_000, budget_monthly: 10 * 60_000, disabled: 10 * 60_000, upstream_quota: 5 * 60_000, upstream_denied: 10 * 60_000, not_configured: 10 * 60_000 };
let pausedUntil = 0, pausedWhy: GoogleErrorCode = "paused";
const inflight = new Map<string, Promise<unknown>>();

/** Una llamada al proxy. Evita duplicados en vuelo (misma petición = una sola) y deja de insistir cuando el servidor dice «no» (límite o cuota). */
async function call<T>(body: Record<string, unknown>): Promise<T> {
  if (!PLACES_PROXY_URL) throw new GoogleError("not_configured");
  if (Date.now() < pausedUntil) throw new GoogleError(pausedWhy);
  const key = JSON.stringify(body);
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const p = (async () => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      let res: Response;
      try {
        res = await fetch(PLACES_PROXY_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: key, signal: ctl.signal });
      } catch { throw new GoogleError("network"); }
      if (!res.ok) {
        let code: GoogleErrorCode = res.status === 429 ? "rate_limited" : "upstream_error";
        try { const e = (await res.json() as { error?: string }).error; if (e) code = e as GoogleErrorCode; } catch { /* sin cuerpo */ }
        const pause = PAUSE_MS[code];
        if (pause) { pausedUntil = Date.now() + pause; pausedWhy = code; }
        throw new GoogleError(code);
      }
      return (await res.json()) as T;
    } finally { clearTimeout(timer); }
  })();
  inflight.set(key, p);
  try { return await p; } finally { inflight.delete(key); }
}

/** Clave de traducción para mostrar un error de Google sin enseñar códigos internos. */
export function googleErrorKey(e: unknown): "g.err.rate_limited" | "g.err.budget" | "g.err.down" | "g.err.off" {
  const c = e instanceof GoogleError ? e.code : "network";
  if (c === "rate_limited") return "g.err.rate_limited";
  if (c === "budget_daily" || c === "budget_monthly" || c === "upstream_quota") return "g.err.budget";
  if (c === "not_configured" || c === "disabled") return "g.err.off";
  return "g.err.down";
}

/** Solo para pruebas. */
export function _resetGoogleForTests() { pausedUntil = 0; inflight.clear(); areas.clear(); photoUris.clear(); photoCache.clear(); sessionCache.clear(); acCache.clear(); placeCache.clear(); }

const round = (n: number, d: number) => Number(n.toFixed(d)); // se envía una posición aproximada, no la exacta

// ---------------------------------------------------------------------------------------------------------------------
// Fotos: se piden solo cuando se ven (miniatura visible) y hasta un máximo por búsqueda (PHOTO_LIMIT).
// Google deja la URL de la foto caducar: se guarda solo en memoria y se vuelve a pedir en la siguiente sesión.
// ---------------------------------------------------------------------------------------------------------------------
const PHOTO_TTL = 20 * 60_000, PHOTO_FAIL_TTL = 5 * 60_000;
const photoUris = new Map<string, { uri: string | null; at: number }>();
/** URL temporal de una foto (una petición facturable por foto y tamaño). Devuelve null si no se pudo: la interfaz muestra la inicial. */
export async function resolvePhoto(name: string, width = 260): Promise<string | null> {
  const k = `${name}|${width}`;
  const hit = photoUris.get(k);
  if (hit && Date.now() - hit.at < (hit.uri ? PHOTO_TTL : PHOTO_FAIL_TTL)) return hit.uri;
  try {
    const d = await call<{ photoUri: string }>({ action: "photo", name, width });
    photoUris.set(k, { uri: d.photoUri, at: Date.now() });
    return d.photoUri;
  } catch {
    photoUris.set(k, { uri: null, at: Date.now() });
    return null;
  }
}
/** Cuántas miniaturas de Google se piden por búsqueda (configurable con VITE_PHOTO_LIMIT; 0 = ninguna). */
export const photoLimit = () => PHOTO_LIMIT;

function distM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000, rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// El identificador del local (place_id) SÍ se puede guardar según las condiciones de Google.
const pidKey = (id: string) => `safebite:gpid:${id}`;
/** place_id ya conocido de un local de SafeBite (solo el identificador, que sí se puede guardar). */
export function knownPlaceId(r: Pick<Restaurant, "id" | "googlePlaceId">): string | undefined {
  if (r.googlePlaceId) return r.googlePlaceId;
  try { return localStorage.getItem(pidKey(r.id)) ?? undefined; } catch { return undefined; }
}

/** place_id de un local: si ya se conoce NO se consulta nada. Si no, una búsqueda Pro acotada a 200 m, aceptada solo si coinciden nombre y dirección. */
async function findPlaceId(r: Restaurant, lang: Lang): Promise<string | null> {
  const known = knownPlaceId(r);
  if (known) return known;
  type Hit = { id: string; displayName?: { text: string }; formattedAddress?: string; location?: { latitude: number; longitude: number } };
  const data = await call<{ places?: Hit[] }>({ action: "match", text: [r.name, r.city].filter(Boolean).join(" "), lang, lat: r.lat, lng: r.lng });
  // La cercanía sola NO identifica un local: solo se acepta un resultado cuyo nombre (y dirección, si la hay) coincidan.
  const hits = (data.places ?? []).filter((p): p is Hit & { location: { latitude: number; longitude: number } } => Boolean(p.location));
  const same = hits.filter(p => findMatch(
    { name: r.name, address: [r.address, r.city].filter(Boolean).join(", "), lat: r.lat, lng: r.lng },
    [{ name: p.displayName?.text ?? "", address: p.formattedAddress, lat: p.location.latitude, lng: p.location.longitude }],
  ).same);
  if (same.length !== 1) return null; // ninguno o ambiguo: mejor sin foto/reseñas que con las de otro local
  const best = same[0];
  try { localStorage.setItem(pidKey(r.id), best.id); } catch { /* ignorar */ }
  return best.id;
}

interface PlaceDetails {
  photos?: { name: string; authorAttributions?: { displayName?: string; uri?: string }[] }[];
  displayName?: { text: string };
  googleMapsUri?: string;
  rating?: number;
  userRatingCount?: number;
  reviewSummary?: { text?: { text: string }; disclosureText?: { text: string }; reviewsUri?: string };
  reviews?: {
    rating?: number;
    relativePublishTimeDescription?: string;
    text?: { text: string };
    originalText?: { text: string };
    authorAttribution?: { displayName?: string; uri?: string };
  }[];
}

const photoCache = new Map<string, Photo | null>();
/** Referencia de foto de un sitio de SafeBite (los nombres de foto son gratuitos: se paga al pedir la imagen, y solo si se ve). */
export async function fetchPhoto(r: Restaurant, lang: Lang): Promise<Photo | null> {
  if (photoCache.has(r.id)) return photoCache.get(r.id) ?? null;
  try {
    const pid = await findPlaceId(r, lang);
    if (!pid) { photoCache.set(r.id, null); return null; }
    const d = await call<PlaceDetails>({ action: "photo_ref", placeId: pid });
    const ph = toPhoto(d) ?? null;
    photoCache.set(r.id, ph);
    return ph;
  } catch { return null; }
}

const reviewOf = (v: NonNullable<PlaceDetails["reviews"]>[number]): GoogleReview => ({
  author: v.authorAttribution?.displayName ?? "",
  authorUri: v.authorAttribution?.uri,
  rating: v.rating,
  when: v.relativePublishTimeDescription,
  text: v.text?.text ?? v.originalText?.text ?? "",
});

const SESSION_TTL = 15 * 60_000;
const sessionCache = new Map<string, { at: number; info: GoogleInfo | null }>(); // solo memoria: las reseñas no se guardan en disco
/** Consulta a Google SOLO cuando alguien pulsa el botón (así se controla el gasto). */
export async function fetchGoogleInfo(r: Restaurant, lang: Lang): Promise<GoogleInfo | null> {
  const key = `${r.id}:${lang}`;
  const c = sessionCache.get(key);
  if (c && Date.now() - c.at < SESSION_TTL) return c.info;
  const pid = await findPlaceId(r, lang);
  if (!pid) { sessionCache.set(key, { at: Date.now(), info: null }); return null; }
  const d = await call<PlaceDetails>({ action: "info", placeId: pid, lang });
  const info: GoogleInfo = {
    name: d.displayName?.text ?? r.name,
    mapsUri: d.googleMapsUri,
    rating: d.rating,
    ratingCount: d.userRatingCount,
    summary: d.reviewSummary?.text?.text
      ? { text: d.reviewSummary.text.text, disclosure: d.reviewSummary.disclosureText?.text, uri: d.reviewSummary.reviewsUri }
      : undefined,
    reviews: (d.reviews ?? []).map(reviewOf),
  };
  sessionCache.set(key, { at: Date.now(), info });
  return info;
}

/** Lo que dicen las reseñas visibles de Google: NUNCA es un nivel ni una verificación. */
export type Signal = GoogleEvidence;
export interface Candidate extends Signal {
  kind?: string;
  photo?: Photo;
  gid: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  mapsUri?: string;
  rating?: number;
  ratingCount?: number;
  shop: boolean;
  /** Solo las reseñas que hablan de gluten o contienen un aviso, ya analizadas. */
  reviews: GoogleReview[];
  /** Nombre de un local ya conocido que PODRÍA ser el mismo. No se fusionan: solo se avisa. */
  possibleDuplicateOf?: string;
}

const SHOP_TYPES = ["bakery", "grocery_store", "store", "food_store", "supermarket", "market", "meal_takeaway", "confectionery", "dessert_shop"];

type SearchPlace = PlaceDetails & { id: string; formattedAddress?: string; primaryType?: string; types?: string[]; location?: { latitude: number; longitude: number } };

const NAME_RE = /gluten|glutin|c[eé]l[ií]a|coeliac|celiac/i;

// ---------------------------------------------------------------------------------------------------------------------
// Descubrimiento PROGRESIVO. La primera consulta es la misma que haría una persona en Google Maps: solo «gluten», y Google ordena por
// las reseñas que lo mencionan. Con UNA petición (hasta 20 sitios) ya hay resultados útiles. «Buscar más» añade pasos de este orden:
//   [consulta, página]  (0,1) → (0,2) → (1,1) → (2,1) → (0,3) → (1,2)     — como mucho 6 peticiones, nunca las 9 de antes.
// ---------------------------------------------------------------------------------------------------------------------
export const DISCOVER_STEPS: [number, number][] = [[0, 1], [0, 2], [1, 1], [2, 1], [0, 3], [1, 2]];
const EXPAND_BATCH = 2;
const AREA_TTL = 15 * 60_000, AREA_MAX = 6;
interface Area { at: number; places: Map<string, SearchPlace>; viaGluten: Set<string>; next: (string | null | undefined)[]; done: number; busy?: Promise<void> }
const areas = new Map<string, Area>();

// Text Search solo admite restricción rectangular en el servidor (la zona queda limitada de verdad). Aquí solo se calcula la clave de caché.
const areaKey = (lat: number, lng: number, radiusM: number, lang: Lang) => `${lat.toFixed(2)},${lng.toFixed(2)},${Math.round(radiusM / 1000)},${lang}`;

const runnable = (a: Area, i: number) => { const [q, page] = DISCOVER_STEPS[i]; return page === 1 || Boolean(a.next[q]); };
/** ¿Queda algún paso por hacer? (los siguientes de una consulta existen solo si Google dio otra página). */
const hasMore = (a: Area) => { for (let i = a.done; i < DISCOVER_STEPS.length; i++) if (runnable(a, i)) return true; return false; };

async function runSteps(a: Area, lat: number, lng: number, radiusM: number, lang: Lang, n: number) {
  let ran = 0;
  while (ran < n && a.done < DISCOVER_STEPS.length) {
    const i = a.done++;
    if (!runnable(a, i)) continue;
    const [q] = DISCOVER_STEPS[i];
    const d = await call<{ places?: SearchPlace[]; nextPageToken?: string }>({
      action: "discover", lang, lat: round(lat, 3), lng: round(lng, 3), radiusM: Math.min(Math.max(Math.round(radiusM), 1000), 50000), query: q,
      ...(DISCOVER_STEPS[i][1] > 1 ? { pageToken: a.next[q] } : {}),
    }).catch(e => { a.done = i; throw e; }); // si falla, ese paso se podrá reintentar
    a.next[q] = d.nextPageToken ?? null;
    for (const p of d.places ?? []) { if (!a.places.has(p.id)) a.places.set(p.id, p); if (q === 0) a.viaGluten.add(p.id); }
    ran++;
  }
}

export interface DiscoverResult { checked: number; found: Candidate[]; matched: Record<string, Signal>; /** ¿hay más resultados por pedir con «buscar más»? */ more: boolean; /** peticiones hechas en esta zona */ requests: number }

/** Busca en Google Maps sitios cuyas reseñas hablan de gluten. Por defecto UNA petición; con `expand` pide otro lote (máx. 6 en total).
 *  Devuelve candidatos nuevos y, para los locales ya conocidos, la señal de Google (id -> señal). Repetir la misma zona no repite peticiones. */
export async function discoverGoogle(lat: number, lng: number, radiusM: number, lang: Lang, known: Restaurant[], opts: { expand?: boolean } = {}): Promise<DiscoverResult> {
  const ck = areaKey(lat, lng, radiusM, lang);
  let a = areas.get(ck);
  if (a && Date.now() - a.at > AREA_TTL) { areas.delete(ck); a = undefined; }
  if (!a) {
    a = { at: Date.now(), places: new Map(), viaGluten: new Set(), next: [], done: 0 };
    areas.set(ck, a);
    while (areas.size > AREA_MAX) areas.delete(areas.keys().next().value as string);
  }
  const area = a;
  // Sin dos peticiones simultáneas para la misma zona: la segunda espera a la primera.
  if (area.busy) await area.busy.catch(() => undefined);
  if (area.done === 0 || (opts.expand && hasMore(area))) {
    const work = runSteps(area, lat, lng, radiusM, lang, area.done === 0 ? 1 : EXPAND_BATCH);
    area.busy = work;
    try { await work; } catch (e) { if (area.places.size === 0) areas.delete(ck); throw e; } finally { area.busy = undefined; }
  }
  return build(area, lat, lng, radiusM, lang, known);
}

function build(area: Area, lat: number, lng: number, radiusM: number, lang: Lang, known: Restaurant[]): DiscoverResult {
  void lang;
  const places = [...area.places.values()];
  const found: Candidate[] = [];
  const matched: Record<string, Signal> = {};
  const knownRefs: (PlaceRef & { id: string })[] = known.map(k => ({ id: k.id, googlePlaceId: knownPlaceId(k), name: k.name, address: k.address, lat: k.lat, lng: k.lng }));
  for (const p of places) {
    if (!p.location) continue;
    const la = p.location.latitude, lo = p.location.longitude;
    if (distM(lat, lng, la, lo) > radiusM * 1.05) continue; // por si Google devuelve algo fuera
    const reviews = (p.reviews ?? []).map(reviewOf);
    const analyzed = reviews.map(v => ({ ...v, a: analyzeReview(v.text) }));
    const sig: Signal = summarizeReviews(reviews);
    const nameSays = NAME_RE.test(p.displayName?.text ?? "");
    const kinds = [p.primaryType, ...(p.types ?? [])].filter(Boolean) as string[];
    const food = kinds.some(k => /restaurant|cafe|bar|bakery|food|pizza|meal|dessert|confectionery/.test(k));
    // Se enseña (para poder localizarlo) si las reseñas visibles hablan de gluten, si el nombre lo dice o si Google lo devolvió para «gluten».
    // Nada de esto le da nivel alguno ni lo marca como verificado: ver classifyCandidate.
    if (!acceptCandidate({ mentions: sig.mentions, cautions: sig.cautions, nameSaysGluten: nameSays, viaGlutenQuery: area.viaGluten.has(p.id), food })) continue;
    // Coincidencia conservadora (matching.ts): el place_id manda; la cercanía sola nunca fusiona.
    const m = findMatch({ googlePlaceId: p.id, name: p.displayName?.text ?? "", address: p.formattedAddress, lat: la, lng: lo }, knownRefs);
    if (m.same) { matched[m.same.id!] = sig; continue; }
    const possibleDuplicateOf = m.possible?.name;
    const isRestaurant = kinds.some(k => k.includes("restaurant") || k === "cafe" || k === "bar");
    found.push({
      gid: p.id, name: p.displayName?.text ?? "", address: p.formattedAddress ?? "", lat: la, lng: lo,
      mapsUri: p.googleMapsUri, rating: p.rating, ratingCount: p.userRatingCount, photo: toPhoto(p), kind: p.primaryType,
      shop: !isRestaurant && kinds.some(k => SHOP_TYPES.includes(k)),
      reviews: analyzed.filter(v => v.a.mentionsGluten || v.a.caution.length).map(({ a, ...v }) => ({ ...v, caution: a.caution.length ? a.caution : undefined })),
      possibleDuplicateOf,
      ...sig,
    });
  }
  // Orden: con menciones visibles primero (más menciones antes); las tiendas al final. Es un orden, no una clasificación.
  found.sort((x, y) => Number(x.shop) - Number(y.shop) || Number(y.mentions > 0) - Number(x.mentions > 0) || y.mentions - x.mentions);
  // Solo las primeras PHOTO_LIMIT miniaturas se piden a Google (cada foto es una petición): el resto muestra la inicial.
  found.forEach((c, i) => { if (i >= PHOTO_LIMIT) c.photo = undefined; });
  return { checked: places.length, found, matched, more: hasMore(area), requests: area.done };
}

export interface SearchHit {
  gid: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  mapsUri?: string;
  photo?: Photo;
  kind?: string;
  area: boolean; // ciudad, pueblo o barrio (no un local)
}

const typesArea = (kinds: (string | undefined)[]) => kinds.some(k => k === "locality" || k === "sublocality" || k === "neighborhood" || k === "postal_town" || (k?.startsWith("administrative_area") ?? false));
type NamedPlace = PlaceDetails & { id: string; formattedAddress?: string; primaryType?: string; types?: string[]; location?: { latitude: number; longitude: number } };
const toHit = (p: NamedPlace): SearchHit | null => p.location ? {
  gid: p.id, name: p.displayName?.text ?? "", address: p.formattedAddress ?? "",
  lat: p.location.latitude, lng: p.location.longitude, mapsUri: p.googleMapsUri,
  photo: toPhoto(p), kind: p.primaryType, area: typesArea([p.primaryType, ...(p.types ?? [])]),
} : null;

/** Búsqueda por nombre (local, ciudad, pueblo...). Una sola petición Pro, sin valoraciones ni reseñas. */
export async function searchByName(text: string, lat: number, lng: number, lang: Lang): Promise<SearchHit[]> {
  const d = await call<{ places?: NamedPlace[] }>({ action: "name", text, lang, lat: round(lat, 2), lng: round(lng, 2) });
  return (d.places ?? []).flatMap(p => { const h = toHit(p); return h ? [h] : []; });
}

const AC_TTL = 5 * 60_000;
const acCache = new Map<string, { at: number; list: { id: string; text: string }[] }>();
/** Sugerencias mientras se escribe (Autocomplete). El token de sesión agrupa las peticiones; la misma entrada no se repite. */
export async function autocomplete(input: string, token: string, lat: number, lng: number, lang: Lang): Promise<{ id: string; text: string }[]> {
  const q = input.trim();
  const key = `${q.toLowerCase()}|${lang}|${token}`;
  const c = acCache.get(key);
  if (c && Date.now() - c.at < AC_TTL) return c.list;
  const d = await call<{ suggestions?: { placePrediction?: { placeId: string; text?: { text: string } } }[] }>({ action: "autocomplete", input: q, sessionToken: token, lang, lat: round(lat, 2), lng: round(lng, 2) });
  const list = (d.suggestions ?? []).flatMap(x => x.placePrediction ? [{ id: x.placePrediction.placeId, text: x.placePrediction.text?.text ?? "" }] : []);
  acCache.set(key, { at: Date.now(), list });
  if (acCache.size > 50) acCache.delete(acCache.keys().next().value as string);
  return list;
}

const placeCache = new Map<string, { at: number; hit: SearchHit | null }>();
/** Datos de un sitio elegido en las sugerencias o pulsado en el mapa (cierra la sesión de Autocomplete). */
export async function placeById(id: string, token: string, lang: Lang): Promise<SearchHit | null> {
  const key = `${id}|${lang}`;
  const c = placeCache.get(key);
  if (c && Date.now() - c.at < SESSION_TTL) return c.hit;
  const p = await call<NamedPlace>({ action: "place", placeId: id, sessionToken: token, lang });
  const hit = toHit(p);
  placeCache.set(key, { at: Date.now(), hit });
  if (placeCache.size > 50) placeCache.delete(placeCache.keys().next().value as string);
  return hit;
}

// ---- Proponer un sitio con el formulario ya relleno ----
export interface Proposal { name: string; address: string; city: string; cuisine: string; level: SafetyLevel; sourceUrl: string; lat?: number; lng?: number; googlePlaceId?: string }

const CUISINE: Record<string, Record<Lang, string>> = {
  pizza_restaurant: { es: "Pizzería", ca: "Pizzeria", en: "Pizzeria", fr: "Pizzeria" },
  bakery: { es: "Panadería / pastelería", ca: "Fleca / pastisseria", en: "Bakery", fr: "Boulangerie / pâtisserie" },
  cafe: { es: "Cafetería", ca: "Cafeteria", en: "Café", fr: "Café" },
  coffee_shop: { es: "Cafetería", ca: "Cafeteria", en: "Café", fr: "Café" },
  bar: { es: "Bar de tapas", ca: "Bar", en: "Bar", fr: "Bar" },
  italian_restaurant: { es: "Italiana", ca: "Italià", en: "Italian", fr: "Italien" },
  hamburger_restaurant: { es: "Hamburguesería", ca: "Hamburgueseria", en: "Burgers", fr: "Burgers" },
  brunch_restaurant: { es: "Brunch", ca: "Brunch", en: "Brunch", fr: "Brunch" },
  ice_cream_shop: { es: "Heladería", ca: "Gelateria", en: "Ice cream", fr: "Glacier" },
};

/** Datos del formulario a partir del sitio elegido. La dirección sale del texto de Google; las coordenadas NO se copian de Google
 *  (sus condiciones solo dejan guardarlas 30 días): se obtienen de OpenStreetMap en `geocode`. */
export function proposalFrom(x: { name: string; address: string; kind?: string; gid?: string }, lang: Lang): Proposal {
  const parts = x.address.split(",").map(s => s.trim()).filter(Boolean);
  const pi = parts.findIndex(p => /^\d{4,5}\s+\S+/.test(p));
  const city = pi >= 0 ? parts[pi].replace(/^\d{4,5}\s+/, "") : (parts[parts.length - 3] ?? parts[1] ?? "");
  const street = pi > 0 ? parts.slice(0, pi).join(", ") : parts[0] ?? "";
  return {
    name: x.name, address: street, city,
    cuisine: CUISINE[x.kind ?? ""]?.[lang] ?? (lang === "en" ? "Restaurant" : lang === "fr" ? "Restaurant" : lang === "ca" ? "Restaurant" : "Restaurante"),
    // Nada de Google se convierte en nivel: la persona que propone debe aportar la información y, si puede, la prueba.
    level: 0,
    sourceUrl: "",
    googlePlaceId: x.gid,
  };
}

/** Coordenadas desde OpenStreetMap (Nominatim) a partir de la dirección. Una petición por clic, nunca en bucle. */
export async function geocode(p: Proposal, lang: Lang): Promise<{ lat: number; lng: number } | null> {
  try {
    const q = [p.address, p.city].filter(Boolean).join(", ");
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=${lang}&q=${encodeURIComponent(q)}`);
    const d = (await res.json()) as { lat: string; lon: string }[];
    return d[0] ? { lat: Number(d[0].lat), lng: Number(d[0].lon) } : null;
  } catch { return null; }
}
