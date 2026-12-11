-- Deshace 001_classification_model.sql
-- Aviso: si hay locales con level = 0 la reversión se detiene (no se inventa un nivel para ellos):
-- cámbialos o bórralos antes. Las verificaciones nuevas (con nota) se conservan como verified = true.

begin;

do $$
begin
  if exists (select 1 from public.places where level = 0) then
    raise exception 'Hay locales con level = 0. Cámbialos antes de revertir (no se les asigna un nivel automáticamente).';
  end if;
end $$;

drop trigger if exists places_guard on public.places;
drop function if exists public.places_guard();

alter table public.places drop constraint if exists places_verified_needs_evidence;

-- Recupera el estado anterior de los registros antiguos
update public.places set verified = true where legacy_verified = true;

alter table public.places drop column if exists legacy_verified;
alter table public.places drop column if exists origin;
alter table public.places drop column if exists verification_note;
alter table public.places drop column if exists verified_at;

alter table public.places drop constraint if exists places_level_check;
alter table public.places add constraint places_level_check check (level in (1, 2, 3));

commit;
