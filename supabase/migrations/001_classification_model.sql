-- SafeBite · Migración 001 · modelo de clasificación (nivel declarado ≠ verificación)
-- NO está aplicada. Revísala y ejecútala tú en Supabase → SQL Editor. Es compatible con los datos existentes.
-- Para deshacerla: 001_classification_model.down.sql
--
-- Qué hace:
--   1) Permite level = 0 ("sin información suficiente").
--   2) Añade verified_at y verification_note: una verificación solo cuenta con fecha Y nota de evidencia.
--   3) Los registros antiguos con verified = true NO tienen evidencia: se desmarcan (verified = false) y se
--      guarda el valor anterior en legacy_verified para poder revisarlos uno a uno o deshacer el cambio.
--   4) Añade origin ('community' | 'venue') para distinguir información aportada por la comunidad de la declarada por el local.
--   5) Un trigger pone verified_at = now() al verificar y obliga a origin = 'community' a quien no sea admin.
-- No cambia ninguna política RLS ni ningún permiso.

begin;

alter table public.places drop constraint if exists places_level_check;
alter table public.places add constraint places_level_check check (level in (0, 1, 2, 3));

alter table public.places add column if not exists verified_at timestamptz;
alter table public.places add column if not exists verification_note text
  check (verification_note is null or char_length(verification_note) between 10 and 500);
alter table public.places add column if not exists origin text not null default 'community'
  check (origin in ('community', 'venue'));
alter table public.places add column if not exists legacy_verified boolean not null default false;

-- Registros antiguos "verificados" sin evidencia: dejan de contar como verificados (reversible con el .down.sql).
update public.places
   set legacy_verified = true, verified = false
 where verified = true and verified_at is null;

alter table public.places drop constraint if exists places_verified_needs_evidence;
alter table public.places add constraint places_verified_needs_evidence
  check (not verified or (verified_at is not null and verification_note is not null));

create or replace function public.places_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and not public.is_admin() then
    new.origin := 'community';          -- nadie puede declararse "establecimiento" al proponer
  end if;
  if new.verified and (tg_op = 'INSERT' or not coalesce(old.verified, false)) then
    new.verified_at := now();           -- la fecha la pone la base de datos, no el navegador
  elsif not new.verified then
    new.verified_at := null;
    new.verification_note := null;
  end if;
  return new;
end $$;

drop trigger if exists places_guard on public.places;
create trigger places_guard before insert or update on public.places
  for each row execute function public.places_guard();

commit;
