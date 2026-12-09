// Conexión a Supabase. Estas dos claves son PÚBLICAS por diseño (van en la web);
// la seguridad la dan las reglas del archivo supabase/schema.sql.
// NUNCA pongas aquí la clave "service_role" / "secret".
// Si se vacían, las cuentas y la base de datos se apagan y la app funciona como antes.
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || "https://bggszcbcmracihjzlmnl.supabase.co";
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY || "sb_publishable_515n_qdAWt1E1hbybFqbZQ_tE-gL0Gk";
