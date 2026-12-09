// Conexión a Supabase. Estas dos claves son PÚBLICAS por diseño (van en la web);
// la seguridad la dan las reglas del archivo supabase/schema.sql.
// NUNCA pongas aquí la clave "service_role" / "secret".
// Si se vacían, las cuentas y la base de datos se apagan y la app funciona como antes.
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || "https://bggszcbcmracihjzlmnl.supabase.co";
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY || "sb_publishable_515n_qdAWt1E1hbybFqbZQ_tE-gL0Gk";

// Clave de Google Places API (New). Debe estar RESTRINGIDA por referente HTTP a la web
// (https://laiabargallo.github.io/*) y solo a "Places API (New)", con tope diario de gasto.
// Mientras esté vacía, el botón «Qué dice Google sobre gluten» no aparece.
export const GOOGLE_PLACES_KEY: string = import.meta.env.VITE_GOOGLE_PLACES_KEY || "AIzaSyDjSjtBOPBiRpw3otUf6UzBT456Li1axbs";

// Pinta en el mapa los sitios descubiertos en Google. OJO: las condiciones de Google Maps Platform pueden
// prohibir mostrar datos de Places sobre un mapa que no sea de Google. Revisar antes del lanzamiento público.
export const GOOGLE_ON_MAP = true;
