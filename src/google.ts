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


export interface Candidate {
  gid: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  mapsUri?: string;
  rating?: number;
  ratingCount?: number;
  mentions: number;
  reviews: GoogleReview[];
}

const QUERY: Record<Lang, string> = {
  es: "restaurante sin gluten celíacos",
  ca: "restaurant sense gluten celíacs",
  en: "gluten free restaurant coeliac",
  fr: "restaurant sans gluten cœliaque",
};

/** Busca en Google Maps sitios cuyas reseñas hablan de gluten (una sola petición por pulsación). */
export async function discoverGoogle(lat: number, lng: number, radiusM: number, lang: Lang, known: Restaurant[]): Promise<{ checked: number; found: Candidate[] }> {
  const data = await call<{ places?: (PlaceDetails & { id: string; formattedAddress?: string; location?: { latitude: number; longitude: number } })[] }>(
    `${BASE}/places:searchText`,
    {
      method: "POST",
      body: JSON.stringify({
        textQuery: QUERY[lang],
        languageCode: lang,
        maxResultCount: 20,
        locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: Math.min(radiusM, 50000) } },
      }),
    },
    "places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.rating,places.userRatingCount,places.reviews",
  );
  const places = data.places ?? [];
  const found: Candidate[] = [];
  for (const p of places) {
    if (!p.location) continue;
    const la = p.location.latitude, lo = p.location.longitude;
    if (known.some(k => distM(k.lat, k.lng, la, lo) < 120)) continue; // ya está en OSM / en la lista
    const reviews = (p.reviews ?? []).map(v => ({
      author: v.authorAttribution?.displayName ?? "",
      authorUri: v.authorAttribution?.uri,
      rating: v.rating,
      when: v.relativePublishTimeDescription,
      text: v.text?.text ?? v.originalText?.text ?? "",
    }));
    const hits = reviews.filter(v => mentionsGluten(v.text));
    if (hits.length === 0) continue;
    found.push({
      gid: p.id, name: p.displayName?.text ?? "", address: p.formattedAddress ?? "", lat: la, lng: lo,
      mapsUri: p.googleMapsUri, rating: p.rating, ratingCount: p.userRatingCount,
      mentions: hits.length, reviews: hits,
    });
  }
  found.sort((a, b) => b.mentions - a.mentions);
  return { checked: places.length, found };
}
