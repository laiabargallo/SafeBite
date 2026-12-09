import { GOOGLE_PLACES_KEY } from "./config";
import type { Lang } from "./i18n";
import type { Restaurant } from "./types";

export const googleEnabled = Boolean(GOOGLE_PLACES_KEY);

export interface GoogleReview {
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

// Cualquier palabra que contenga alguna de estas raíces (varios idiomas).
export const GLUTEN_RE = /([^\s,.;:!?()"]*(?:gluten|glutin|glúten|c[eœé]l[ií][aá]c|c[eœé]liaq|coeliac|zöliakie|zoliakie|celiachi)[^\s,.;:!?()"]*)/gi;
export const mentionsGluten = (s: string) => new RegExp(GLUTEN_RE.source, "i").test(s);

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
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": GOOGLE_PLACES_KEY, "X-Goog-FieldMask": mask },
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

async function findPlaceId(r: Restaurant, lang: Lang): Promise<string | null> {
  try { const saved = localStorage.getItem(pidKey(r.id)); if (saved) return saved; } catch { /* sin almacenamiento */ }
  const data = await call<{ places?: { id: string; location?: { latitude: number; longitude: number } }[] }>(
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
    "places.id,places.location",
  );
  const best = (data.places ?? [])
    .filter(p => p.location && distM(r.lat, r.lng, p.location.latitude, p.location.longitude) <= 200)
    .sort((a, b) => distM(r.lat, r.lng, a.location!.latitude, a.location!.longitude) - distM(r.lat, r.lng, b.location!.latitude, b.location!.longitude))[0];
  if (!best) return null;
  try { localStorage.setItem(pidKey(r.id), best.id); } catch { /* ignorar */ }
  return best.id;
}

interface PlaceDetails {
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


export interface Signal { mentions: number; hundred: boolean }
export interface Candidate extends Signal {
  gid: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  mapsUri?: string;
  rating?: number;
  ratingCount?: number;
  shop: boolean;
  reviews: GoogleReview[];
}

// Frases que indican que TODO el local es sin gluten (varios idiomas).
const HUNDRED_RE = /100\s?%|cien por cien|toda la (carta|comida|cocina)|todo (el (men[uú]|producto|local|obrador)|es|lo que) .{0,20}sin gluten|todos los platos|carta (sin gluten|libre)|certificad|sin contaminaci|tot (és|el men[uú]|el producte)|toute la carte|tout est|everything is gluten|entire (menu|kitchen)|dedicated gluten|all (the )?(menu|food|dishes)/i;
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
const MASK = "nextPageToken,places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.rating,places.userRatingCount,places.reviews,places.primaryType,places.types";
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
    const hits = reviews.filter(v => mentionsGluten(v.text));
    const nameSays = NAME_RE.test(p.displayName?.text ?? "");
    const kinds0 = [p.primaryType, ...(p.types ?? [])].filter(Boolean) as string[];
    const food = kinds0.some(k => /restaurant|cafe|bar|bakery|food|pizza|meal|dessert|confectionery/.test(k));
    // Se acepta si las reseñas visibles lo dicen, si el nombre lo dice, o si Google lo devolvió para "gluten" y es un local de comida.
    if (hits.length === 0 && !nameSays && !(viaGluten.has(p.id) && food)) continue;
    const sig: Signal = { mentions: hits.length, hundred: nameSays || hits.some(v => HUNDRED_RE.test(v.text)) };
    const near = known.filter(k => distM(k.lat, k.lng, la, lo) < 120).sort((a, b) => distM(a.lat, a.lng, la, lo) - distM(b.lat, b.lng, la, lo))[0];
    if (near) { matched[near.id] = sig; continue; }
    const kinds = [p.primaryType, ...(p.types ?? [])].filter(Boolean) as string[];
    const isRestaurant = kinds.some(k => k.includes("restaurant") || k === "cafe" || k === "bar");
    found.push({
      gid: p.id, name: p.displayName?.text ?? "", address: p.formattedAddress ?? "", lat: la, lng: lo,
      mapsUri: p.googleMapsUri, rating: p.rating, ratingCount: p.userRatingCount,
      shop: !isRestaurant && kinds.some(k => SHOP_TYPES.includes(k)),
      reviews: hits, ...sig,
    });
  }
  found.sort((a, b) => Number(a.shop) - Number(b.shop) || Number(b.hundred) - Number(a.hundred) || b.mentions - a.mentions);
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
    "places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.rating,places.userRatingCount,places.primaryType,places.types",
  );
  return (d.places ?? []).filter(p => p.location).map(p => {
    const kinds = [p.primaryType, ...(p.types ?? [])];
    return {
      gid: p.id, name: p.displayName?.text ?? "", address: p.formattedAddress ?? "",
      lat: p.location!.latitude, lng: p.location!.longitude, mapsUri: p.googleMapsUri,
      rating: p.rating, ratingCount: p.userRatingCount,
      area: kinds.some(k => k === "locality" || k === "sublocality" || k === "neighborhood" || k === "postal_town" || (k?.startsWith("administrative_area") ?? false)),
    };
  });
}
