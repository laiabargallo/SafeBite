-- SafeBite · Reversión de la migración 002.
-- Por seguridad NO borra si hay datos en las tablas nuevas (evidencia, reportes o registro): son datos de moderación.
-- Haz una copia (ver supabase/MIGRATIONS.md). Para borrar igualmente:   set app.force_down = 'on';   antes de ejecutar este archivo.
-- No toca nada de la migración 001.

begin;

do $$
begin
  if coalesce(current_setting('app.force_down', true), '') <> 'on'
     and ((select count(*) from public.place_evidence) + (select count(*) from public.place_reports) + (select count(*) from public.moderation_log)) > 0 then
    raise exception 'Hay datos en place_evidence / place_reports / moderation_log. Cópialos y, si quieres borrarlos, ejecuta antes: set app.force_down = ''on'';';
  end if;
  if coalesce(current_setting('app.force_down', true), '') <> 'on'
     and exists (select 1 from public.places where google_place_id is not null or needs_review) then
    raise exception 'Hay locales con google_place_id o needs_review. Cópialos o ejecuta antes: set app.force_down = ''on'';';
  end if;
end $$;

drop table if exists public.moderation_log;
drop table if exists public.place_reports;
drop table if exists public.place_evidence;
drop table if exists public.app_settings;
drop function if exists public.place_reports_guard();
drop function if exists public.valid_features(jsonb);

drop index if exists public.places_google_place_id_key;
alter table public.places drop column if exists google_place_id;
alter table public.places drop column if exists needs_review;

-- Vuelve el trigger de la 001
create or replace function public.places_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and not public.is_admin() then
    new.origin := 'community';
  end if;
  if new.verified and (tg_op = 'INSERT' or not coalesce(old.verified, false)) then
    new.verified_at := now();
  elsif not new.verified then
    new.verified_at := null;
    new.verification_note := null;
  end if;
  return new;
end $$;

commit;
