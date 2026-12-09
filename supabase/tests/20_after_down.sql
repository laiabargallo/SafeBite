-- Tras 002.down: las tablas y columnas nuevas ya no existen y el esquema de la 001 sigue intacto.
do $$
begin
  if to_regclass('public.place_evidence') is not null or to_regclass('public.place_reports') is not null
     or to_regclass('public.moderation_log') is not null or to_regclass('public.app_settings') is not null then
    raise exception 'quedan tablas de la 002';
  end if;
  if exists (select 1 from information_schema.columns where table_name = 'places' and column_name in ('google_place_id', 'needs_review')) then
    raise exception 'quedan columnas de la 002';
  end if;
  if not exists (select 1 from information_schema.columns where table_name = 'places' and column_name = 'verification_note') then
    raise exception 'se ha perdido la 001';
  end if;
  if (select count(*) from public.places) = 0 then raise exception 'se han perdido locales'; end if;
  raise notice 'ok: down limpio, 001 intacta, locales conservados';
end $$;
