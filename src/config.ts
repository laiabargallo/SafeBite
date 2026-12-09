// Conexión a Supabase. Estas dos claves son PÚBLICAS por diseño (van en la web);
// la seguridad la dan las reglas del archivo supabase/schema.sql.
// NUNCA pongas aquí la clave "service_role" / "secret".
// Mientras estén vacías, las cuentas y la base de datos están apagadas y la app funciona como antes.
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || "";
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY || "";
