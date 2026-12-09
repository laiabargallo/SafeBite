// Proxy de Google Places (API New) para SafeBite. Código PURO e inyectable: no usa APIs de Deno, así se prueba con Vitest.
// El cableado real (Deno.serve, variables de entorno, cliente de Supabase) está en index.ts.
//
// Qué garantiza:
//  - La clave de Google del servidor NO sale de aquí: ni en la respuesta, ni en los registros, ni en los errores.
//  - No es un proxy abierto: solo ocho operaciones, cada una con SU endpoint, SU máscara de campos y SUS límites fijos.
//    El cliente no puede elegir URL, método, cabeceras ni máscara.
//  - Toda petición facturable reserva antes cupo de forma atómica (api_consume) y respeta los límites internos diario/mensual.
//  - Límite de ritmo por actor: el actor se deriva en el SERVIDOR (hash con sal diaria de la IP); nunca se confía en un identificador del cliente.
//  - Nada de datos personales en los contadores: ni IP, ni texto de búsqueda, ni coordenadas.

export type Op = "search" | "details" | "photo" | "autocomplete";
export type Lang = "es" | "ca" | "en" | "fr";

export interface Deps {
  env: { googleKey: string; rateSalt: string; allowedOrigins: string[]; perMinute: number; perDay: number; globalPerMinute: number };
  fetch: typeof fetch;
  /** Reserva atómica de cupo. 'ok' o el motivo del bloqueo. */
  consume(op: Op, sku: string): Promise<"ok" | "disabled" | "daily_limit" | "monthly_limit">;
  recordError(op: Op, sku: string): Promise<void>;
  rateHit(bucket: string, windowSeconds: number, max: number): Promise<boolean>;
  log(line: Record<string, unknown>): void;
  now(): Date;
}

// ---------- Operaciones permitidas (endpoint, máscara y SKU fijos) ----------
const BASE = "https://places.googleapis.com/v1";
const MASK_MATCH = "places.id,places.location,places.displayName,places.formattedAddress";
const MASK_DISCOVER = "nextPageToken,places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.rating,places.userRatingCount,places.reviews,places.primaryType,places.types,places.photos";
const MASK_NAME = "places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.primaryType,places.types,places.photos";
const MASK_INFO = "id,displayName,googleMapsUri,rating,userRatingCount,reviews,reviewSummary";
const MASK_PHOTOS = "photos";
const MASK_PLACE = "id,displayName,formattedAddress,location,googleMapsUri,primaryType,types,photos";

// Consultas de descubrimiento permitidas (el cliente solo elige un índice).
export const DISCOVER_QUERIES: Record<Lang, string[]> = {
  es: ["gluten", "sin gluten celíacos", "100% sin gluten"],
  ca: ["gluten", "sense gluten celíacs", "100% sense gluten"],
  en: ["gluten", "gluten free coeliac", "100% gluten free"],
  fr: ["gluten", "sans gluten cœliaque", "100% sans gluten"],
};

const LANGS: Lang[] = ["es", "ca", "en", "fr"];
const ID_RE = /^[A-Za-z0-9_-]{10,255}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{8,64}$/;
const PAGE_RE = /^[A-Za-z0-9_\-+/=.]{1,2048}$/;
const PHOTO_RE = /^places\/[A-Za-z0-9_-]{10,255}\/photos\/[A-Za-z0-9_-]{10,2048}$/;
const PHOTO_HOST_RE = /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//;
const TEXT_MAX = 80;

export class Bad extends Error { constructor(m: string) { super(m); } }
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const lat = (v: unknown) => { if (!isNum(v) || v < -90 || v > 90) throw new Bad("lat"); return v; };
const lng = (v: unknown) => { if (!isNum(v) || v < -180 || v > 180) throw new Bad("lng"); return v; };
const lang = (v: unknown): Lang => { if (typeof v !== "string" || !LANGS.includes(v as Lang)) throw new Bad("lang"); return v as Lang; };
const placeId = (v: unknown) => { if (typeof v !== "string" || !ID_RE.test(v)) throw new Bad("place_id"); return v; };
const token = (v: unknown) => { if (typeof v !== "string" || !TOKEN_RE.test(v)) throw new Bad("session_token"); return v; };
const text = (v: unknown, min = 1) => {
  if (typeof v !== "string") throw new Bad("text");
  const t = v.normalize("NFC").replace(/\s+/g, " ").trim();
  // eslint-disable-next-line no-control-regex
  if (t.length < min || t.length > TEXT_MAX || /[\u0000-\u001f\u007f<>]/.test(t)) throw new Bad("text");
  return t;
};
const radius = (v: unknown) => { if (!isNum(v)) throw new Bad("radius"); return Math.min(Math.max(Math.round(v), 1000), 50000); };

function rect(la: number, lo: number, r: number) {
  const dLat = r / 111320, dLng = r / (111320 * Math.max(Math.cos((la * Math.PI) / 180), 0.01));
  return { rectangle: { low: { latitude: la - dLat, longitude: lo - dLng }, high: { latitude: la + dLat, longitude: lo + dLng } } };
}
const bias = (la: number, lo: number, r: number) => ({ circle: { center: { latitude: la, longitude: lo }, radius: r } });

interface Plan { op: Op; sku: string; url: string; method: "GET" | "POST"; mask: string; body?: unknown }

/** Valida la petición del cliente y la convierte en UNA llamada concreta a Google. Cualquier otra cosa → Bad. */
export function plan(input: unknown): Plan {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new Bad("body");
  const b = input as Record<string, unknown>;
  switch (b.action) {
    case "discover": { // Text Search con reseñas (Enterprise + Atmosphere)
      const l = lang(b.lang), la = lat(b.lat), lo = lng(b.lng), r = radius(b.radiusM);
      const qi = b.query; if (typeof qi !== "number" || !Number.isInteger(qi) || qi < 0 || qi >= DISCOVER_QUERIES[l].length) throw new Bad("query");
      const pt = b.pageToken === undefined ? undefined : (typeof b.pageToken === "string" && PAGE_RE.test(b.pageToken) ? b.pageToken : (() => { throw new Bad("page_token"); })());
      return { op: "search", sku: "text_search_enterprise_atmosphere", url: `${BASE}/places:searchText`, method: "POST", mask: MASK_DISCOVER,
        body: { textQuery: DISCOVER_QUERIES[l][qi], languageCode: l, pageSize: 20, ...(pt ? { pageToken: pt } : {}), locationRestriction: rect(la, lo, r) } };
    }
    case "match": { // localizar el place_id de un local ya conocido (Pro)
      const l = lang(b.lang), la = lat(b.lat), lo = lng(b.lng);
      return { op: "search", sku: "text_search_pro", url: `${BASE}/places:searchText`, method: "POST", mask: MASK_MATCH,
        body: { textQuery: text(b.text, 2), languageCode: l, maxResultCount: 3, locationBias: bias(la, lo, 200) } };
    }
    case "name": { // búsqueda por nombre del usuario (Pro: sin valoraciones ni reseñas)
      const l = lang(b.lang), la = lat(b.lat), lo = lng(b.lng);
      return { op: "search", sku: "text_search_pro", url: `${BASE}/places:searchText`, method: "POST", mask: MASK_NAME,
        body: { textQuery: text(b.text, 2), languageCode: l, pageSize: 10, locationBias: bias(la, lo, 50000) } };
    }
    case "autocomplete": {
      const l = lang(b.lang), la = lat(b.lat), lo = lng(b.lng);
      return { op: "autocomplete", sku: "autocomplete_request", url: `${BASE}/places:autocomplete`, method: "POST", mask: "",
        body: { input: text(b.input, 3), sessionToken: token(b.sessionToken), languageCode: l, locationBias: bias(la, lo, 50000) } };
    }
    case "place": { // detalles del sitio elegido en las sugerencias: cierra la sesión de Autocomplete (Pro)
      return { op: "details", sku: "details_pro", method: "GET", mask: MASK_PLACE,
        url: `${BASE}/places/${encodeURIComponent(placeId(b.placeId))}?languageCode=${lang(b.lang)}&sessionToken=${encodeURIComponent(token(b.sessionToken))}` };
    }
    case "photo_ref": { // solo los nombres de foto: "Essentials (IDs Only)", sin coste de detalle
      return { op: "details", sku: "details_essentials_ids_only", method: "GET", mask: MASK_PHOTOS, url: `${BASE}/places/${encodeURIComponent(placeId(b.placeId))}` };
    }
    case "info": { // reseñas y valoración, solo cuando alguien pulsa el botón (Enterprise + Atmosphere)
      return { op: "details", sku: "details_enterprise_atmosphere", method: "GET", mask: MASK_INFO, url: `${BASE}/places/${encodeURIComponent(placeId(b.placeId))}?languageCode=${lang(b.lang)}` };
    }
    case "photo": { // resuelve una foto a una URL temporal (skipHttpRedirect): la clave nunca llega al navegador
      const n = b.name; if (typeof n !== "string" || !PHOTO_RE.test(n)) throw new Bad("photo_name");
      const w = b.width; if (typeof w !== "number" || !Number.isInteger(w) || w < 100 || w > 800) throw new Bad("width");
      return { op: "photo", sku: "place_photo", method: "GET", mask: "", url: `${BASE}/${n}/media?maxWidthPx=${w}&skipHttpRedirect=true` };
    }
    default: throw new Bad("action");
  }
}

// ---------- Respuestas ----------
const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });

export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> | null {
  if (!origin || !allowed.includes(origin)) return null;
  return { "Access-Control-Allow-Origin": origin, "Vary": "Origin", "Access-Control-Allow-Headers": "content-type, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "600" };
}

async function actor(req: Request, salt: string, now: Date): Promise<string> {
  // cf-connecting-ip lo pone Cloudflare (por delante de Supabase); si falta, se usa la ÚLTIMA entrada de x-forwarded-for (la añadida por la infraestructura, no la que pueda mandar el cliente).
  // La IP solo se usa en memoria para sacar un hash con sal secreta + día: no se guarda y no se puede deshacer.
  const ip = (req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",").pop() ?? "unknown").trim();
  const data = new TextEncoder().encode(`${salt}|${now.toISOString().slice(0, 10)}|${ip}`);
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(h.slice(0, 12), x => x.toString(16).padStart(2, "0")).join("");
}

const BLOCK_MSG: Record<string, string> = { disabled: "disabled", daily_limit: "budget_daily", monthly_limit: "budget_monthly" };

export async function handle(req: Request, d: Deps): Promise<Response> {
  const cors = corsHeaders(req.headers.get("origin"), d.env.allowedOrigins);
  const h = cors ?? {};
  if (req.method === "OPTIONS") return cors ? new Response(null, { status: 204, headers: h }) : json(403, { error: "origin" });
  if (req.method !== "POST") return json(405, { error: "method" }, h);
  if (!cors) return json(403, { error: "origin" });
  if (!d.env.googleKey) return json(503, { error: "not_configured" }, h);

  const raw = await req.text();
  if (raw.length > 4096) return json(413, { error: "too_large" }, h);
  let pl: Plan;
  try { pl = plan(JSON.parse(raw)); } catch (e) { return json(400, { error: "invalid", field: e instanceof Bad ? e.message : "body" }, h); }

  const now = d.now();
  const who = await actor(req, d.env.rateSalt, now);
  const [okMin, okDay, okAll] = await Promise.all([
    d.rateHit(`m:${who}`, 60, d.env.perMinute),
    d.rateHit(`d:${who}`, 86400, d.env.perDay),
    d.rateHit("g:all", 60, d.env.globalPerMinute),
  ]);
  if (!okMin || !okDay || !okAll) { d.log({ ev: "rate_limited", op: pl.op, scope: !okAll ? "global" : !okMin ? "minute" : "day" }); return json(429, { error: "rate_limited", retryAfter: 60 }, { ...h, "Retry-After": "60" }); }

  const reserve = await d.consume(pl.op, pl.sku);
  if (reserve !== "ok") { d.log({ ev: "blocked", op: pl.op, sku: pl.sku, why: reserve }); return json(503, { error: BLOCK_MSG[reserve] ?? "budget" }, { ...h, "Retry-After": "3600" }); }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await d.fetch(pl.url, {
      method: pl.method, signal: ctl.signal,
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": d.env.googleKey, ...(pl.mask ? { "X-Goog-FieldMask": pl.mask } : {}) },
      ...(pl.body ? { body: JSON.stringify(pl.body) } : {}),
    });
    if (!res.ok) {
      await d.recordError(pl.op, pl.sku);
      d.log({ ev: "upstream_error", op: pl.op, sku: pl.sku, status: res.status });
      // Mensaje de Google NO se reenvía (puede incluir datos de la petición): solo una categoría.
      const kind = res.status === 429 ? "upstream_quota" : res.status === 403 ? "upstream_denied" : res.status === 400 || res.status === 404 ? "upstream_rejected" : "upstream_error";
      return json(res.status === 429 ? 503 : 502, { error: kind }, h);
    }
    const data = await res.json() as Record<string, unknown>;
    if (pl.op === "photo") {
      const uri = typeof data.photoUri === "string" && PHOTO_HOST_RE.test(data.photoUri) ? data.photoUri : null;
      if (!uri) { await d.recordError(pl.op, pl.sku); return json(502, { error: "upstream_error" }, h); }
      return json(200, { photoUri: uri }, h);
    }
    d.log({ ev: "ok", op: pl.op, sku: pl.sku });
    return json(200, data, h);
  } catch (e) {
    await d.recordError(pl.op, pl.sku);
    d.log({ ev: "upstream_failure", op: pl.op, sku: pl.sku, timeout: e instanceof DOMException && e.name === "AbortError" });
    return json(502, { error: "upstream_error" }, h);
  } finally { clearTimeout(timer); }
}
