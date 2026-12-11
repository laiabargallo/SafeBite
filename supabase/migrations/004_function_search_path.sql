-- SafeBite · Migración 004 · fija el search_path de public.valid_features
-- Requiere la 002 aplicada. Reversión: 004_function_search_path.down.sql
--
-- Qué hace: el asesor de seguridad de Supabase avisa de que valid_features (migración 002) no tiene search_path fijo.
-- Se fija a pg_catalog, pg_temp: la función solo usa operadores y funciones de jsonb, así que no cambia su comportamiento.
-- No toca datos ni permisos.

begin;

alter function public.valid_features(jsonb) set search_path = pg_catalog, pg_temp;

commit;
