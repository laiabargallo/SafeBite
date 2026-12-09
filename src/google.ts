import { GOOGLE_PLACES_KEY } from "./config";
import type { Lang } from "./i18n";
import { acceptCandidate, analyzeReview, GLUTEN_RE, mentionsGluten, summarizeReviews, type CautionReason, type GoogleEvidence } from "./classification";
import { findMatch, type PlaceRef } from "./matching";
import type { Restaurant, SafetyLevel } from "./types";

export const googleEnabled = Boolean(GOOGLE_PLACES_KEY);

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
/** URL de la foto (se pide solo cuando se muestra: cada foto tiene coste). */
export const photoUrl = (name: string, w = 480) => `https://places.googleapis.com/v1/${name}/media?maxWidthPx=${w}&key=${GOOGLE_PLACES_KEY}`;

const BASE = "https://places.googleapis.com/v1";
const sessionCache = new Map<string, GoogleInfo | null>(); // solo memoria: las reseñas no se guardan en disco

function distM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000, rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

async function call<T>(url: string, init: RequestInit, mask: string): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": GOOGLE_PLACES_KEY, ...(mask ? { "X-Goog-FieldMask": mask } : {}) },
  });
  const body = await res.text();
  if (!res.ok) {
    let msg = body.slice(0, 160);
    try { msg = (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? msg; } catch { /* texto plano */ }
    throw new Error(`HTTP ${res.status}: ${msg}`);
  }
  return JSON.parse(body) as T;
}

// El identificador del local (place_id) SÍ se puede guardar según las condiciones de Google.
const pidKey = (id: string) => `safebite:gpid:${id}`;
/** place_id ya conocido de un local de SafeBite (solo el identificador, que sí se puede guardar). */
export function knownPlaceId(r: Pick<Restaurant, "id" | "googlePlaceId">): string | undefined {
  if (r.googlePlaceId) return r.googlePlaceId;
  try { return localStorage.getItem(pidKey(r.id)) ?? undefined; } catch { return undefined; }
}

async function findPlaceId(r: Restaurant, lang: Lang): Promise<string | null> {
  try { const saved = localStorage.getItem(pidKey(r.id)); if (saved) return saved; } catch { /* sin almacenamiento */ }
  type Hit = { id: string; displayName?: { text: string }; formattedAddress?: string; location?: { latitude: number; longitude: number } };
  const data = await call<{ places?: Hit[] }>(
    `${BASE}/places:searchText`,
    {
      method: "POST",
      body: JSON.stringify({
        textQuery: [r.name, r.city].filter(Boolean).join(" "),
        languageCode: lang,
        maxResultCount: 3,
        locationBias: { circle: { center: { latitude: r.lat, longitude: r.lng }, radius: 200 } },
      }),
    },
    // Mismos campos de nivel Pro que antes (location ya lo era): se añaden nombre y dirección para no fiarse solo de la distancia.
    "places.id,places.location,places.displayName,places.formattedAddress",
  );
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
/** Foto de un sitio de SafeBite. Solo se guarda el place_id (permitido); la foto se vuelve a pedir en cada sesión. */
export async function fetchPhoto(r: Restaurant, lang: Lang): Promise<Photo | null> {
  if (photoCache.has(r.id)) return photoCache.get(r.id) ?? null;
  try {
    const pid = await findPlaceId(r, lang);
    if (!pid) { photoCache.set(r.id, null); return null; }
    const d = await call<PlaceDetails>(`${BASE}/places/${encodeURIComponent(pid)}`, { method: "GET" }, "photos");
    const ph = toPhoto(d) ?? null;
    photoCache.set(r.id, ph);
    return ph;
  } catch { return null; }
}

/** Consulta a Google SOLO cuando alguien pulsa el botón (así se controla el gasto). */
export async function fetchGoogleInfo(r: Restaurant, lang: Lang): Promise<GoogleInfo | null> {
  const key = `${r.id}:${lang}`;
  if (sessionCache.has(key)) return sessionCache.get(key) ?? null;
  const pid = await findPlaceId(r, lang);
  if (!pid) { sessionCache.set(key, null); return null; }
  const d = await call<PlaceDetails>(
    `${BASE}/places/${encodeURIComponent(pid)}?languageCode=${lang}`,
    { method: "GET" },
    "id,displayName,googleMapsUri,rating,userRatingCount,reviews,reviewSummary",
  );
  const info: GoogleInfo = {
    name: d.displayName?.text ?? r.name,
    mapsUri: d.googleMapsUri,
    rating: d.rating,
    ratingCount: d.userRatingCount,
    summary: d.reviewSummary?.text?.text
      ? { text: d.reviewSummary.text.text, disclosure: d.reviewSummary.disclosureText?.text, uri: d.reviewSummary.reviewsUri }
      : undefined,
    reviews: (d.reviews ?? []).map(v => ({
      author: v.authorAttribution?.displayName ?? "",
      authorUri: v.authorAttribution?.uri,
      rating: v.rating,
      when: v.relativePublishTimeDescription,
      text: v.text?.text ?? v.originalText?.text ?? "",
    })),
  };
  sessionCache.set(key, info);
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

// La primera consulta es la misma que haría una persona en Google Maps: solo "gluten".
// Google ordena por las reseñas que lo mencionan, así que sus resultados se aceptan aunque las 5 reseñas visibles no lo digan.
const QUERIES: Record<Lang, string[]> = {
  es: ["gluten", "sin gluten celíacos", "100% sin gluten"],
  ca: ["gluten", "sense gluten celíacs", "100% sense gluten"],
  en: ["gluten", "gluten free coeliac", "100% gluten free"],
  fr: ["gluten", "sans gluten cœliaque", "100% sans gluten"],
};
const NAME_RE = /gluten|glutin|c[eé]l[ií]a|coeliac|celiac/i;
const MASK = "nextPageToken,places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.rating,places.userRatingCount,places.reviews,places.primaryType,places.types,places.photos";
const discoverCache = new Map<string, { checked: number; found: Candidate[]; matched: Record<string, Signal> }>();

// Text Search solo admite restricción rectangular: la zona queda limitada de verdad (no solo "preferida").
function rect(lat: number, lng: number, r: number) {
  const dLat = r / 111320, dLng = r / (111320 * Math.cos((lat * Math.PI) / 180));
  return { rectangle: { low: { latitude: lat - dLat, longitude: lng - dLng }, high: { latitude: lat + dLat, longitude: lng + dLng } } };
}

async function searchPages(query: string, lat: number, lng: number, radiusM: number, lang: Lang): Promise<SearchPlace[]> {
  const out: SearchPlace[] = [];
  let token: string | undefined;
  for (let page = 0; page < 3; page++) { // Google da hasta 3 páginas de 20
    const d = await call<{ places?: SearchPlace[]; nextPageToken?: string }>(
      `${BASE}/places:searchText`,
      {
        method: "POST",
        body: JSON.stringify({
          textQuery: query, languageCode: lang, pageSize: 20, pageToken: token,
          locationRestriction: rect(lat, lng, Math.min(Math.max(radiusM, 1000), 50000)),
        }),
      },
      MASK,
    );
    out.push(...(d.places ?? []));
    token = d.nextPageToken;
    if (!token) break;
  }
  return out;
}

/** Busca en Google Maps sitios cuyas reseñas hablan de gluten: varias búsquedas con hasta 60 resultados cada una.
 *  Devuelve candidatos nuevos y, para los locales ya conocidos, la señal de Google (id -> señal). */
export async function discoverGoogle(lat: number, lng: number, radiusM: number, lang: Lang, known: Restaurant[]): Promise<{ checked: number; found: Candidate[]; matched: Record<string, Signal> }> {
  const ck = `${lat.toFixed(2)},${lng.toFixed(2)},${Math.round(radiusM / 1000)},${lang},${known.length}`;
  const cached = discoverCache.get(ck);
  if (cached) return cached;
  const settled = await Promise.allSettled(QUERIES[lang].map(q => searchPages(q, lat, lng, radiusM, lang)));
  const ok = settled.filter((r): r is PromiseFulfilledResult<SearchPlace[]> => r.status === "fulfilled");
  if (ok.length === 0) throw (settled[0] as PromiseRejectedResult).reason;
  const byId = new Map<string, SearchPlace>();
  for (const r of ok) for (const p of r.value) if (!byId.has(p.id)) byId.set(p.id, p);
  const viaGluten = new Set((settled[0].status === "fulfilled" ? settled[0].value : []).map(p => p.id));
  const places = [...byId.values()];
  const found: Candidate[] = [];
  const matched: Record<string, Signal> = {};
  const knownRefs: (PlaceRef & { id: string })[] = known.map(k => ({ id: k.id, googlePlaceId: knownPlaceId(k), name: k.name, address: k.address, lat: k.lat, lng: k.lng }));
  for (const p of places) {
    if (!p.location) continue;
    const la = p.location.latitude, lo = p.location.longitude;
    if (distM(lat, lng, la, lo) > radiusM * 1.05) continue; // por si Google devuelve algo fuera
    const reviews = (p.reviews ?? []).map(v => ({
      author: v.authorAttribution?.displayName ?? "",
      authorUri: v.authorAttribution?.uri,
      rating: v.rating,
      when: v.relativePublishTimeDescription,
      text: v.text?.text ?? v.originalText?.text ?? "",
    }));
    const analyzed = reviews.map(v => ({ ...v, a: analyzeReview(v.text) }));
    const sig: Signal = summarizeReviews(reviews);
    const nameSays = NAME_RE.test(p.displayName?.text ?? "");
    const kinds = [p.primaryType, ...(p.types ?? [])].filter(Boolean) as string[];
    const food = kinds.some(k => /restaurant|cafe|bar|bakery|food|pizza|meal|dessert|confectionery/.test(k));
    // Se enseña (para poder localizarlo) si las reseñas visibles hablan de gluten, si el nombre lo dice o si Google lo devolvió para «gluten».
    // Nada de esto le da nivel alguno ni lo marca como verificado: ver classifyCandidate.
    if (!acceptCandidate({ mentions: sig.mentions, cautions: sig.cautions, nameSaysGluten: nameSays, viaGlutenQuery: viaGluten.has(p.id), food })) continue;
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
  found.sort((a, b) => Number(a.shop) - Number(b.shop) || Number(b.mentions > 0) - Number(a.mentions > 0) || b.mentions - a.mentions);
  const res = { checked: places.length, found, matched };
  discoverCache.set(ck, res);
  return res;
}

export interface SearchHit {
  gid: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  mapsUri?: string;
  rating?: number;
  ratingCount?: number;
  photo?: Photo;
  kind?: string;
  area: boolean; // ciudad, pueblo o barrio (no un local)
}

/** Búsqueda por nombre (local, ciudad, pueblo...). Una sola petición, sin reseñas (más barata). */
export async function searchByName(text: string, lat: number, lng: number, lang: Lang): Promise<SearchHit[]> {
  const d = await call<{ places?: (PlaceDetails & { id: string; formattedAddress?: string; primaryType?: string; types?: string[]; location?: { latitude: number; longitude: number } })[] }>(
    `${BASE}/places:searchText`,
    {
      method: "POST",
      body: JSON.stringify({
        textQuery: text, languageCode: lang, pageSize: 10,
        locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 50000 } },
      }),
    },
    "places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.rating,places.userRatingCount,places.primaryType,places.types,places.photos",
  );
  return (d.places ?? []).filter(p => p.location).map(p => {
    const kinds = [p.primaryType, ...(p.types ?? [])];
    return {
      gid: p.id, name: p.displayName?.text ?? "", address: p.formattedAddress ?? "",
      lat: p.location!.latitude, lng: p.location!.longitude, mapsUri: p.googleMapsUri,
      rating: p.rating, ratingCount: p.userRatingCount, photo: toPhoto(p), kind: p.primaryType,
      area: kinds.some(k => k === "locality" || k === "sublocality" || k === "neighborhood" || k === "postal_town" || (k?.startsWith("administrative_area") ?? false)),
    };
  });
}

const typesArea = (kinds: (string | undefined)[]) => kinds.some(k => k === "locality" || k === "sublocality" || k === "neighborhood" || k === "postal_town" || (k?.startsWith("administrative_area") ?? false));

/** Sugerencias mientras se escribe (Autocomplete). El token de sesión agrupa las peticiones en un solo cobro. */
export async function autocomplete(input: string, token: string, lat: number, lng: number, lang: Lang): Promise<{ id: string; text: string }[]> {
  const d = await call<{ suggestions?: { placePrediction?: { placeId: string; text?: { text: string } } }[] }>(
    `${BASE}/places:autocomplete`,
    { method: "POST", body: JSON.stringify({ input, sessionToken: token, languageCode: lang, locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 50000 } } }) },
    "",
  );
  return (d.suggestions ?? []).flatMap(x => x.placePrediction ? [{ id: x.placePrediction.placeId, text: x.placePrediction.text?.text ?? "" }] : []);
}

/** Datos de un sitio elegido en las sugerencias (cierra la sesión de Autocomplete). */
export async function placeById(id: string, token: string, lang: Lang): Promise<SearchHit | null> {
  const p = await call<PlaceDetails & { id: string; formattedAddress?: string; primaryType?: string; types?: string[]; location?: { latitude: number; longitude: number } }>(
    `${BASE}/places/${encodeURIComponent(id)}?languageCode=${lang}&sessionToken=${encodeURIComponent(token)}`,
    { method: "GET" },
    "id,displayName,formattedAddress,location,googleMapsUri,rating,userRatingCount,primaryType,types,photos",
  );
  if (!p.location) return null;
  return {
    gid: p.id, name: p.displayName?.text ?? "", address: p.formattedAddress ?? "",
    lat: p.location.latitude, lng: p.location.longitude, mapsUri: p.googleMapsUri,
    rating: p.rating, ratingCount: p.userRatingCount, photo: toPhoto(p), kind: p.primaryType, area: typesArea([p.primaryType, ...(p.types ?? [])]),
  };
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
