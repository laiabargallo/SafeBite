// Conexión a Supabase. Estas dos claves son PÚBLICAS por diseño (van en la web);
// la seguridad la dan las reglas del archivo supabase/schema.sql.
// NUNCA pongas aquí la clave "service_role" / "secret".
// Si se vacían, las cuentas y la base de datos se apagan y la app funciona como antes.
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || "https://bggszcbcmracihjzlmnl.supabase.co";
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY || "sb_publishable_515n_qdAWt1E1hbybFqbZQ_tE-gL0Gk";

// ---- Google ----
// Dos claves distintas, con propósitos distintos (ver docs/google-cloud-setup.md):
//  · VITE_GOOGLE_MAPS_KEY: clave PÚBLICA del navegador. Solo "Maps JavaScript API", restringida por referente HTTP a la web.
//    Sin ella se usa el mapa de OpenStreetMap y los sitios de Google salen solo en la lista.
//  · La clave de Places es PRIVADA y vive únicamente como secreto de la Edge Function (GOOGLE_PLACES_SERVER_KEY).
//    No existe ninguna variable VITE_ para ella: lo que empieza por VITE_ acaba dentro del código público.
// Mientras no haya proxy configurado, el botón «Qué dice Google sobre gluten» y el descubrimiento en Google no aparecen.
export const GOOGLE_MAPS_KEY: string = import.meta.env.VITE_GOOGLE_MAPS_KEY || "";
export const PLACES_PROXY_URL: string = import.meta.env.VITE_PLACES_PROXY_URL || ""; // p. ej. https://<proyecto>.supabase.co/functions/v1/google-places (solo cuando la función esté desplegada)

/** Máximo de miniaturas de Google por búsqueda (cada foto es una petición facturable). 0 = sin fotos. */
const photoLimit = Number(import.meta.env.VITE_PHOTO_LIMIT ?? 8);
export const PHOTO_LIMIT: number = Number.isFinite(photoLimit) ? Math.min(Math.max(Math.trunc(photoLimit), 0), 40) : 8;

// IMPORTANTE (Google Maps Platform Service Specific Terms, sección 15.2): el contenido de Places API
// NO puede usarse junto a un mapa que no sea de Google. Por eso los sitios descubiertos en Google solo
// se dibujan en el mapa de Google (GMap.tsx); con el mapa de OpenStreetMap salen solo en la lista (15.1).
