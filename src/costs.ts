// Estimador de costes de Google Maps Platform. ES UNA ESTIMACIÓN INTERNA, no la factura de Google:
// la factura real depende de tu cuenta de facturación, de la región, de descuentos y de lo que Google contabilice.
//
// Fuente de los precios: Google Maps Platform «core services pricing list» (lista GLOBAL, USD, por 1.000 eventos facturables).
//   https://developers.google.com/maps/billing-and-pricing/pricing   — «Last updated 2026-11-19 UTC», consultada el 2026-12-09.
// Fuente campo → SKU: https://developers.google.com/maps/documentation/places/web-service/data-fields  (se factura el SKU MÁS ALTO de la máscara).
// Fuente de facturación (sesiones de Autocomplete, etc.): https://developers.google.com/maps/documentation/places/web-service/usage-and-billing
// No hay crédito mensual general: cada SKU tiene su propio «tope de uso gratuito» mensual (columna «Free usage cap» de la lista).
// La facturación es GRADUADA por tramos de volumen mensual; Google suma el uso de todos los proyectos de la misma cuenta de facturación.
// Si algún precio cambia, se cambia aquí y SOLO aquí: lo usan el panel de administración, las pruebas y docs/google-costs.md.

export const PRICING_SOURCE = { list: "global (USD)", updated: "2026-11-19", retrieved: "2026-12-09", url: "https://developers.google.com/maps/billing-and-pricing/pricing" } as const;

export interface Sku {
  /** Nombre oficial en la lista de precios. */
  official: string;
  /** Eventos gratis al mes. Infinity = SKU que aparece como «Unlimited» (coste 0). */
  freeCap: number;
  /** USD por 1.000 eventos en cada tramo mensual tras el tope gratuito: ≤100.000 · ≤500.000 · ≤1.000.000 · ≤5.000.000 · más. */
  tiers: [number, number, number, number, number];
}
const T = (a: number, b: number, c: number, d: number, e: number): Sku["tiers"] => [a, b, c, d, e];

/** Los ids son los que usa la Edge Function en api_usage_daily.sku. */
export const SKUS: Record<string, Sku> = {
  text_search_pro:                   { official: "Places API Text Search Pro",                        freeCap: 5000,     tiers: T(32, 25.6, 19.2, 9.6, 2.4) },
  text_search_enterprise:            { official: "Places API Text Search Enterprise",                 freeCap: 1000,     tiers: T(35, 28, 21, 10.5, 2.63) },
  text_search_enterprise_atmosphere: { official: "Places API Text Search Enterprise + Atmosphere",    freeCap: 1000,     tiers: T(40, 32, 24, 12, 3.4) },
  details_essentials_ids_only:       { official: "Places API Place Details Essentials (IDs Only)",    freeCap: Infinity, tiers: T(0, 0, 0, 0, 0) },
  details_pro:                       { official: "Places API Place Details Pro",                      freeCap: 5000,     tiers: T(17, 13.6, 10.2, 5.1, 1.28) },
  details_enterprise:                { official: "Places API Place Details Enterprise",               freeCap: 1000,     tiers: T(20, 16, 12, 6, 1.51) },
  details_enterprise_atmosphere:     { official: "Places API Place Details Enterprise + Atmosphere",  freeCap: 1000,     tiers: T(25, 20, 15, 7.5, 2.28) },
  place_photo:                       { official: "Places API Place Details Photos",                   freeCap: 1000,     tiers: T(7, 5.6, 4.2, 2.1, 0.53) },
  autocomplete_request:              { official: "Autocomplete Requests",                             freeCap: 10000,    tiers: T(2.83, 2.27, 1.7, 0.85, 0.21) },
  // No pasa por el proxy (la carga del mapa la factura Google al navegador con la clave pública), pero cuenta para el estudio de costes.
  dynamic_maps:                      { official: "Dynamic Maps (Maps JavaScript API)",                freeCap: 10000,    tiers: T(7, 5.6, 4.2, 2.1, 0.53) },
};

const BOUNDS = [100_000, 500_000, 1_000_000, 5_000_000, Infinity];

/** Coste mensual en USD de `n` eventos de un SKU (tope gratuito + tramos graduados). Un SKU desconocido devuelve null: no se inventa un precio. */
export function monthlyCost(sku: string, n: number): number | null {
  const s = SKUS[sku];
  if (!s) return null;
  if (n <= s.freeCap) return 0;
  let cost = 0, from = s.freeCap;
  for (let i = 0; i < BOUNDS.length && from < n; i++) {
    const upTo = Math.min(n, BOUNDS[i]);
    if (upTo > from) { cost += ((upTo - from) / 1000) * s.tiers[i]; from = upTo; }
  }
  return Math.round(cost * 100) / 100;
}

export interface Usage { [sku: string]: number }
export interface CostLine { sku: string; official: string; events: number; freeCap: number; cost: number | null }
export interface CostSummary { lines: CostLine[]; total: number; unknownSkus: string[] }

/** Coste de un mes a partir de los eventos por SKU. Los SKU sin precio conocido se listan aparte (no suman). */
export function monthlyEstimate(usage: Usage): CostSummary {
  const lines: CostLine[] = [], unknownSkus: string[] = [];
  let total = 0;
  for (const [sku, events] of Object.entries(usage)) {
    const s = SKUS[sku];
    if (!s) { unknownSkus.push(sku); continue; }
    const cost = monthlyCost(sku, events);
    lines.push({ sku, official: s.official, events, freeCap: s.freeCap, cost });
    total += cost ?? 0;
  }
  return { lines, total: Math.round(total * 100) / 100, unknownSkus };
}

/** Precio de la 1.ª petición por encima del tope gratuito, en USD por evento (para mostrar «coste marginal»). */
export const unitCost = (sku: string): number | null => (SKUS[sku] ? SKUS[sku].tiers[0] / 1000 : null);

// ------------------------------------------------------------------------------------------------------------------
// Escenarios (docs/google-costs.md). Todos los supuestos de uso están aquí, a la vista, y son SUPUESTOS, no mediciones.
// ------------------------------------------------------------------------------------------------------------------
export interface Assumptions {
  /** búsquedas por usuario activo al mes (cada una dispara un descubrimiento en Google) */
  searchesPerUser: number;
  /** peticiones de descubrimiento por búsqueda */
  discoverRequests: number;
  /** de ellas, las que son de la primera consulta (el resto, de «buscar más») ya van incluidas en discoverRequests */
  /** miniaturas de Google que realmente se ven por búsqueda */
  photosPerSearch: number;
  /** % de búsquedas en las que la persona pulsa «Qué dice Google» (detalles con reseñas) */
  infoClicks: number;
  /** consultas por nombre (Enter) por usuario al mes */
  nameSearchesPerUser: number;
  /** peticiones de autocompletar por usuario al mes (sin sesiones completadas: peor caso) */
  autocompletePerUser: number;
  /** clics en el mapa que piden detalle de un sitio (Pro) por usuario al mes */
  placeClicksPerUser: number;
  /** locales conocidos que necesitan localizar su place_id (una sola vez; luego se guarda el identificador) por usuario al mes */
  matchesPerUser: number;
  /** cargas del mapa de Google por usuario al mes */
  mapLoadsPerUser: number;
}

/** Consumo ANTES de esta fase (código de la fase 2): 3 consultas × hasta 3 páginas = 9 búsquedas con reseñas, hasta 40 locales con foto
 *  (cada uno: localizar + detalle de foto + imagen) y fotos de los candidatos, sin tope. Se supone una media de 30 imágenes por búsqueda. */
export const BEFORE: Assumptions = { searchesPerUser: 4, discoverRequests: 9, photosPerSearch: 30, infoClicks: 0.5, nameSearchesPerUser: 2, autocompletePerUser: 12, placeClicksPerUser: 2, matchesPerUser: 20, mapLoadsPerUser: 6 };
/** Consumo DESPUÉS: 1 petición por búsqueda (más una «buscar más» de 2 en el 25 % de los casos), fotos limitadas a 8 y solo las visibles. */
export const AFTER: Assumptions = { searchesPerUser: 4, discoverRequests: 1 + 0.25 * 2, photosPerSearch: 6, infoClicks: 0.5, nameSearchesPerUser: 2, autocompletePerUser: 12, placeClicksPerUser: 2, matchesPerUser: 4, mapLoadsPerUser: 6 };

/** Eventos por SKU y mes para `users` usuarios activos. */
export function scenarioUsage(users: number, a: Assumptions, mode: "before" | "after"): Usage {
  const searches = users * a.searchesPerUser;
  const photos = searches * a.photosPerSearch;
  const u: Usage = {
    text_search_enterprise_atmosphere: searches * a.discoverRequests,
    place_photo: photos,
    details_enterprise_atmosphere: searches * a.infoClicks,
    text_search_pro: users * (a.nameSearchesPerUser + a.matchesPerUser),
    autocomplete_request: users * a.autocompletePerUser,
    details_pro: users * a.placeClicksPerUser,
    dynamic_maps: users * a.mapLoadsPerUser,
  };
  // Antes la búsqueda por nombre y el detalle del sitio elegido pedían también valoración (nivel Enterprise); ahora son Pro (sin valoración).
  // El detalle de fotos (Details con máscara «photos») es «Essentials (IDs Only)»: gratuito antes y ahora; lo que cuesta es la imagen.
  if (mode === "before") {
    u.text_search_enterprise = users * a.nameSearchesPerUser; u.text_search_pro -= users * a.nameSearchesPerUser;
    u.details_enterprise = users * a.placeClicksPerUser; u.details_pro -= users * a.placeClicksPerUser;
  }
  return Object.fromEntries(Object.entries(u).map(([k, v]) => [k, Math.round(v)]));
}
