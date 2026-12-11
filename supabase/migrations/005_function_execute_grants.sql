-- SafeBite · Migración 005 · retira EXECUTE innecesario de funciones SECURITY DEFINER
-- Requiere la 001–004. Reversión: 005_function_execute_grants.down.sql
--
-- Qué hace (el asesor de seguridad de Supabase avisa de que estas funciones se pueden llamar desde la API pública):
--   * places_guard() y place_reports_guard(): solo son funciones de trigger. PostgreSQL no comprueba EXECUTE al
--     disparar un trigger, así que se retira a PUBLIC/anon/authenticated sin afectar a su funcionamiento.
--   * is_admin(): solo la usan políticas RLS "to authenticated" y la app (rpc) con sesión iniciada. Se retira a
--     PUBLIC/anon; se mantiene para authenticated. Sin sesión, la app ya trata el error como "no es admin".
-- No toca datos ni políticas.

begin;

revoke all on function public.places_guard()        from public, anon, authenticated;
revoke all on function public.place_reports_guard() from public, anon, authenticated;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

commit;
