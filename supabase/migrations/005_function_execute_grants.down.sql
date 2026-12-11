-- Deshace la 005: restaura los permisos de EXECUTE anteriores (los que tenían por defecto).
begin;

grant execute on function public.places_guard()        to public, anon, authenticated;
grant execute on function public.place_reports_guard() to public, anon, authenticated;
grant execute on function public.is_admin()            to public, anon, authenticated;

commit;
