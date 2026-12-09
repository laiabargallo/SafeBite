-- SafeBite · Migración 002 · evidencia de verificación, reportes de problemas y registro de moderación
-- NO está aplicada. Requiere la 001 aplicada antes. Haz copia de seguridad ANTES (ver supabase/MIGRATIONS.md).
-- Para deshacerla: 002_verification_reports.down.sql
--
-- Qué hace (todo es aditivo; no borra ni reinterpreta datos existentes):
--   1) places.google_place_id  Identificador de Google (solo el ID, que Google permite guardar). Único si existe.
--   2) places.needs_review     Marca "pendiente de revisión" que solo pone un moderador.
--   3) app_settings            Periodo de caducidad de las verificaciones (por defecto 180 días) y aviso previo.
--   4) place_evidence          Historial de comprobaciones: declaradas por el local o comprobadas por SafeBite.
--                              Solo se añade (no hay UPDATE ni DELETE): el historial se conserva.
--   5) place_reports           Reportes de problemas de usuarios con cuenta. Cola PRIVADA: solo el admin los lee.
--                              Límites de uso aplicados por trigger.
--   6) moderation_log          Decisiones del moderador (quién, cuándo, motivo). Solo admin; solo se añade.
-- NO migra nada como "comprobado": los registros antiguos no obtienen evidencia automática.
-- Depende de public.is_admin() (ya existente en schema.sql).

begin;

-- 1) y 2) columnas nuevas en places ------------------------------------------------------------
alter table public.places add column if not exists google_place_id text
  check (google_place_id is null or google_place_id ~ '^[A-Za-z0-9_-]{10,255}$');
alter table public.places add column if not exists needs_review boolean not null default false;

create unique index if not exists places_google_place_id_key
  on public.places (google_place_id) where google_place_id is not null;

-- 3) configuración -------------------------------------------------------------------------------
create table if not exists public.app_settings (
  id          boolean primary key default true check (id),   -- una sola fila
  review_days integer not null default 180 check (review_days between 30 and 730),
  warn_days   integer not null default 30  check (warn_days between 0 and 180),
  updated_at  timestamptz not null default now()
);
insert into public.app_settings (id) values (true) on conflict do nothing;

-- 4) evidencia ------------------------------------------------------------------------------------
create or replace function public.valid_features(j jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(j) = 'object'
     and (select count(*) from jsonb_object_keys(j)) = 7
     and j ?& array['exclusiveKitchen','separateArea','separateUtensils','dedicatedFryer','separateStorage','staffTraining','crossContactProtocol']
     and not exists (select 1 from jsonb_each(j) e where e.value not in ('"yes"'::jsonb, '"no"'::jsonb, '"unknown"'::jsonb));
$$;

create table if not exists public.place_evidence (
  id           uuid primary key default gen_random_uuid(),
  place_id     uuid not null references public.places(id) on delete cascade,
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  basis        text not null check (basis in ('venue_declared', 'safebite_checked')),
  source       text not null check (source in ('official_site', 'menu_document', 'phone_call', 'visit', 'certification', 'other')),
  checked_at   date not null check (checked_at <= current_date + 1),
  url          text check (url is null or (url ~ '^https?://\S+$' and char_length(url) <= 500)),
  features     jsonb not null check (public.valid_features(features)),
  observations text check (observations is null or char_length(observations) <= 500),
  -- Una comprobación de SafeBite exige un documento/web O una observación razonada.
  constraint evidence_needs_support check (basis <> 'safebite_checked' or url is not null or char_length(btrim(coalesce(observations, ''))) >= 10)
);
create index if not exists place_evidence_place_idx on public.place_evidence (place_id, checked_at desc);

-- 5) reportes -------------------------------------------------------------------------------------
create table if not exists public.place_reports (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  reporter_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  place_id        uuid not null references public.places(id) on delete cascade,
  reason          text not null check (reason in ('cross_contact', 'adverse', 'wrong_info', 'closed', 'menu_changed', 'protocol_changed', 'other')),
  details         text not null default '' check (char_length(details) <= 500 and details !~* '(https?://|www\.)'),
  status          text not null default 'open' check (status in ('open', 'reviewing', 'dismissed', 'accepted')),
  resolved_at     timestamptz,
  resolved_by     uuid references auth.users(id) on delete set null,
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 500)
);
create index if not exists place_reports_status_idx on public.place_reports (status, created_at desc);
create index if not exists place_reports_rate_idx on public.place_reports (reporter_id, created_at desc);

-- Límites (los mismos que src/reports.ts) + campos de resolución protegidos.
create or replace function public.place_reports_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.reporter_id := auth.uid();
    new.status := 'open'; new.resolved_at := null; new.resolved_by := null; new.resolution_note := null;
    if (select count(*) from place_reports where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 5 then
      raise exception 'report_limit:daily' using errcode = 'P0001';
    end if;
    if exists (select 1 from place_reports where reporter_id = new.reporter_id and place_id = new.place_id and created_at > now() - interval '1 day') then
      raise exception 'report_limit:place' using errcode = 'P0001';
    end if;
    if (select count(*) from place_reports where reporter_id = new.reporter_id and status in ('open', 'reviewing')) >= 20 then
      raise exception 'report_limit:open' using errcode = 'P0001';
    end if;
  else
    -- Solo se resuelve: el contenido del reporte no se edita.
    if (new.reporter_id, new.place_id, new.reason, new.details, new.created_at) is distinct from (old.reporter_id, old.place_id, old.reason, old.details, old.created_at) then
      raise exception 'report_immutable' using errcode = 'P0001';
    end if;
    if new.status is distinct from old.status then
      new.resolved_at := case when new.status in ('dismissed', 'accepted') then now() else null end;
      new.resolved_by := case when new.status in ('dismissed', 'accepted') then auth.uid() else null end;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists place_reports_guard on public.place_reports;
create trigger place_reports_guard before insert or update on public.place_reports
  for each row execute function public.place_reports_guard();

-- 6) registro de moderación ---------------------------------------------------------------------
create table if not exists public.moderation_log (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  admin_id   uuid not null default auth.uid() references auth.users(id) on delete restrict,
  action     text not null check (action in ('approve', 'reject', 'delete', 'set_level', 'verify', 'unverify', 'add_evidence', 'request_review', 'clear_review', 'report_accept', 'report_dismiss', 'report_reviewing', 'set_settings', 'other')),
  place_id   uuid references public.places(id) on delete set null,
  place_name text not null default '',
  report_id  uuid references public.place_reports(id) on delete set null,
  reason     text not null check (char_length(btrim(reason)) between 3 and 500),
  detail     jsonb not null default '{}'::jsonb
);
create index if not exists moderation_log_place_idx on public.moderation_log (place_id, created_at desc);

-- places_guard (de la 001) + una persona no admin no puede marcar "pendiente de revisión" ni fijar el google_place_id de otra cosa.
create or replace function public.places_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and not public.is_admin() then
    new.origin := 'community';
    new.needs_review := false;
  end if;
  if new.verified and (tg_op = 'INSERT' or not coalesce(old.verified, false)) then
    new.verified_at := now();
  elsif not new.verified then
    new.verified_at := null;
    new.verification_note := null;
  end if;
  return new;
end $$;

-- RLS ---------------------------------------------------------------------------------------------
alter table public.app_settings   enable row level security;
alter table public.place_evidence enable row level security;
alter table public.place_reports  enable row level security;
alter table public.moderation_log enable row level security;

drop policy if exists "ver ajustes" on public.app_settings;
create policy "ver ajustes" on public.app_settings for select using (true);
drop policy if exists "admin ajustes" on public.app_settings;
create policy "admin ajustes" on public.app_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "ver evidencia aprobada" on public.place_evidence;
create policy "ver evidencia aprobada" on public.place_evidence
  for select using (exists (select 1 from public.places p where p.id = place_id and p.status = 'approved'));
drop policy if exists "admin ve evidencia" on public.place_evidence;
create policy "admin ve evidencia" on public.place_evidence for select to authenticated using (public.is_admin());
drop policy if exists "admin añade evidencia" on public.place_evidence;
create policy "admin añade evidencia" on public.place_evidence
  for insert to authenticated with check (public.is_admin() and created_by = auth.uid());

drop policy if exists "reportar" on public.place_reports;
create policy "reportar" on public.place_reports
  for insert to authenticated
  with check (reporter_id = auth.uid() and status = 'open'
              and exists (select 1 from public.places p where p.id = place_id and p.status = 'approved'));
drop policy if exists "admin ve reportes" on public.place_reports;
create policy "admin ve reportes" on public.place_reports for select to authenticated using (public.is_admin());
drop policy if exists "admin resuelve reportes" on public.place_reports;
create policy "admin resuelve reportes" on public.place_reports
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin ve registro" on public.moderation_log;
create policy "admin ve registro" on public.moderation_log for select to authenticated using (public.is_admin());
drop policy if exists "admin escribe registro" on public.moderation_log;
create policy "admin escribe registro" on public.moderation_log
  for insert to authenticated with check (public.is_admin() and admin_id = auth.uid());

-- Permisos de tabla (mínimos). Sin UPDATE/DELETE en evidencia ni en el registro: solo se añade.
revoke all on public.app_settings, public.place_evidence, public.place_reports, public.moderation_log from anon, authenticated;
grant select on public.app_settings to anon, authenticated;
grant update (review_days, warn_days, updated_at) on public.app_settings to authenticated;
grant select on public.place_evidence to anon, authenticated;
grant insert on public.place_evidence to authenticated;
grant select, insert on public.place_reports to authenticated;      -- el SELECT lo limita RLS a la admin
grant update (status, resolution_note) on public.place_reports to authenticated;   -- y UPDATE también a la admin
grant select, insert on public.moderation_log to authenticated;
grant usage on sequence public.moderation_log_id_seq to authenticated;

commit;
