-- SafeBite · Migración 003 · seguridad de Supabase y control de consumo de APIs de pago
-- NO está aplicada. Requiere la 001 y la 002. Haz copia de seguridad ANTES (ver supabase/MIGRATIONS.md).
-- Reversión: 003_security_costs.down.sql
--
-- Qué hace:
--  A) Privacidad: nadie puede leer places.user_id ni place_evidence.created_by (identificadores de colaboradores/moderadores).
--  B) Moderación ATÓMICA: la admin ya no hace UPDATE/DELETE/INSERT directos; usa funciones RPC que hacen el cambio Y lo anotan
--     en moderation_log en la misma transacción (admin_moderate_place, admin_record_evidence, admin_resolve_report, admin_save_settings).
--     Quitar permisos directos impide cambios sin registro desde la API pública.
--  C) Verificar exige evidencia suficiente y coherente (misma regla que src/verification.ts: evidence_problems).
--  D) Antispam: bloqueos por usuario (sin carreras) en reportes y límite de propuestas de locales.
--  E) Control de consumo: api_limits (límites internos), api_usage_daily (contadores agregados SIN IP, búsquedas ni ubicaciones),
--     api_rate_buckets (limitador por actor anónimo/hash), RPC api_consume / api_rate_hit solo para service_role (Edge Function).
-- No cambia is_admin() ni los datos existentes.

begin;

-- ===== A) Privacidad de identificadores ====================================================================================
revoke select on public.places from anon, authenticated;
grant select (id, created_at, name, city, address, cuisine, lat, lng, level, notes, source_url, status, verified,
              verified_at, verification_note, origin, legacy_verified, google_place_id, needs_review)
  on public.places to anon, authenticated;

revoke select on public.place_evidence from anon, authenticated;
grant select (id, place_id, created_at, basis, source, checked_at, url, features, observations)
  on public.place_evidence to anon, authenticated;

-- ===== Utilidades ==========================================================================================================
create or replace function public.assert_admin() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
end $$;

-- Mismo criterio que assessEvidence() en src/verification.ts.
create or replace function public.evidence_problems(p_basis text, p_features jsonb, p_level int) returns text[]
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  res text[] := '{}';
  answered int;
  sep_yes int;
  excl text := p_features ->> 'exclusiveKitchen';
  sep text[] := array['separateArea', 'separateUtensils', 'dedicatedFryer', 'separateStorage'];
begin
  if p_basis is distinct from 'safebite_checked' then res := res || 'not_checked'; end if;
  select count(*) into answered from jsonb_each_text(p_features) e where e.value in ('yes', 'no');
  if answered < 3 then res := res || 'too_few'; end if;
  select count(*) into sep_yes from jsonb_each_text(p_features) e where e.key = any(sep) and e.value = 'yes';
  if excl = 'yes' and exists (select 1 from jsonb_each_text(p_features) e where e.key = any(sep) and e.value = 'no') then res := res || 'contradiction'; end if;
  if p_level = 3 and excl is distinct from 'yes' then res := res || 'level3_needs_exclusive'; end if;
  if p_level = 2 and not ((p_features ->> 'crossContactProtocol') = 'yes' or sep_yes >= 2) then res := res || 'level2_needs_protocol'; end if;
  return res;
end $$;

alter table public.moderation_log drop constraint if exists moderation_log_action_check;
alter table public.moderation_log add constraint moderation_log_action_check check (action in
  ('approve', 'reject', 'delete', 'set_level', 'verify', 'unverify', 'add_evidence', 'request_review', 'clear_review',
   'report_accept', 'report_dismiss', 'report_reviewing', 'set_settings', 'set_limits', 'other'));

-- ===== B) RPC de moderación atómica ========================================================================================
create or replace function public.admin_moderate_place(p_place uuid, p_action text, p_reason text, p_level smallint default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare pl public.places%rowtype; log_action text;
begin
  perform public.assert_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  select * into pl from public.places where id = p_place for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if p_action = 'approve' then update public.places set status = 'approved' where id = p_place; log_action := 'approve';
  elsif p_action = 'reject' then update public.places set status = 'rejected', verified = false where id = p_place; log_action := 'reject';
  elsif p_action = 'set_level' then
    if p_level is null or p_level not between 0 and 3 then raise exception 'invalid_level' using errcode = 'P0001'; end if;
    update public.places set level = p_level where id = p_place; log_action := 'set_level';
  elsif p_action = 'unverify' then update public.places set verified = false where id = p_place; log_action := 'unverify';
  elsif p_action = 'request_review' then update public.places set needs_review = true where id = p_place; log_action := 'request_review';
  elsif p_action = 'clear_review' then update public.places set needs_review = false where id = p_place; log_action := 'clear_review';
  elsif p_action = 'delete' then delete from public.places where id = p_place; log_action := 'delete';
  else raise exception 'invalid_action' using errcode = 'P0001'; end if;
  insert into public.moderation_log (admin_id, action, place_id, place_name, reason, detail)
    values (auth.uid(), log_action, case when p_action = 'delete' then null else p_place end, pl.name, btrim(p_reason),
            jsonb_build_object('from_level', pl.level, 'to_level', p_level, 'from_status', pl.status));
end $$;

create or replace function public.admin_record_evidence(
  p_place uuid, p_basis text, p_source text, p_checked_at date, p_url text, p_features jsonb, p_observations text, p_verify boolean, p_reason text
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare pl public.places%rowtype; problems text[]; note text;
begin
  perform public.assert_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  select * into pl from public.places where id = p_place for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  -- Verificar exige una comprobación de SafeBite suficiente y coherente con el nivel que se muestra. Guardar parcial siempre se puede.
  if p_verify then
    problems := public.evidence_problems(p_basis, p_features, pl.level);
    if array_length(problems, 1) > 0 then raise exception 'evidence_insufficient:%', array_to_string(problems, ',') using errcode = 'P0001'; end if;
  end if;
  insert into public.place_evidence (place_id, basis, source, checked_at, url, features, observations, created_by)
    values (p_place, p_basis, p_source, p_checked_at, nullif(p_url, ''), p_features, nullif(btrim(coalesce(p_observations, '')), ''), auth.uid());
  if p_verify then
    note := case when char_length(btrim(coalesce(p_observations, ''))) >= 10 then btrim(p_observations) else 'Comprobado: ' || coalesce(p_url, '') end;
    update public.places set verified = true, verification_note = left(note, 500), needs_review = false where id = p_place;
  end if;
  insert into public.moderation_log (admin_id, action, place_id, place_name, reason, detail)
    values (auth.uid(), case when p_verify then 'verify' else 'add_evidence' end, p_place, pl.name, btrim(p_reason),
            jsonb_build_object('basis', p_basis, 'source', p_source, 'checked_at', p_checked_at, 'verify', p_verify));
end $$;

create or replace function public.admin_resolve_report(p_report uuid, p_status text, p_note text, p_request_review boolean, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare rp public.place_reports%rowtype; pname text;
begin
  perform public.assert_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  if p_status not in ('reviewing', 'dismissed', 'accepted') then raise exception 'invalid_status' using errcode = 'P0001'; end if;
  select * into rp from public.place_reports where id = p_report for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  update public.place_reports set status = p_status, resolution_note = nullif(btrim(coalesce(p_note, '')), '') where id = p_report;
  select name into pname from public.places where id = rp.place_id;
  -- Un aviso nunca cambia nivel ni verificación: como mucho, el moderador pide una nueva revisión.
  if p_status = 'accepted' and p_request_review then update public.places set needs_review = true where id = rp.place_id; end if;
  insert into public.moderation_log (admin_id, action, place_id, place_name, report_id, reason, detail)
    values (auth.uid(), case p_status when 'accepted' then 'report_accept' when 'dismissed' then 'report_dismiss' else 'report_reviewing' end,
            rp.place_id, coalesce(pname, ''), p_report, btrim(p_reason), jsonb_build_object('report_reason', rp.reason, 'request_review', p_request_review));
end $$;

create or replace function public.admin_save_settings(p_review_days int, p_warn_days int, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare old public.app_settings%rowtype;
begin
  perform public.assert_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  select * into old from public.app_settings where id;
  update public.app_settings set review_days = p_review_days, warn_days = p_warn_days, updated_at = now() where id;
  insert into public.moderation_log (admin_id, action, reason, detail)
    values (auth.uid(), 'set_settings', btrim(p_reason), jsonb_build_object('from', jsonb_build_object('review_days', old.review_days, 'warn_days', old.warn_days),
                                                                            'to', jsonb_build_object('review_days', p_review_days, 'warn_days', p_warn_days)));
end $$;

-- Sin permisos directos de escritura: todo cambio de moderación pasa por las RPC de arriba (cambio + registro en una transacción).
revoke update, delete on public.places from authenticated;
revoke insert on public.place_evidence from authenticated;
revoke update on public.place_reports from authenticated;
revoke update on public.app_settings from authenticated;
revoke insert on public.moderation_log from authenticated;
revoke usage on sequence public.moderation_log_id_seq from authenticated;

-- ===== D) Antispam sin carreras ============================================================================================
create or replace function public.place_reports_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.reporter_id := auth.uid();
    new.status := 'open'; new.resolved_at := null; new.resolved_by := null; new.resolution_note := null;
    perform pg_advisory_xact_lock(hashtextextended('report:' || coalesce(new.reporter_id::text, ''), 0));   -- serializa los envíos de una misma persona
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

create or replace function public.places_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' and not public.is_admin() then
    new.origin := 'community';
    new.needs_review := false;
    perform pg_advisory_xact_lock(hashtextextended('place:' || coalesce(auth.uid()::text, ''), 0));
    if (select count(*) from places where user_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
      raise exception 'place_limit:daily' using errcode = 'P0001';
    end if;
    if (select count(*) from places where user_id = auth.uid() and status = 'pending') >= 20 then
      raise exception 'place_limit:pending' using errcode = 'P0001';
    end if;
  end if;
  if new.verified and (tg_op = 'INSERT' or not coalesce(old.verified, false)) then
    new.verified_at := now();
  elsif not new.verified then
    new.verified_at := null;
    new.verification_note := null;
  end if;
  return new;
end $$;

-- ===== E) Control de consumo ===============================================================================================
create table if not exists public.api_limits (
  op            text primary key check (op in ('search', 'details', 'photo', 'autocomplete')),
  daily_limit   integer not null check (daily_limit between 0 and 1000000),
  monthly_limit integer not null check (monthly_limit between 0 and 100000000),
  enabled       boolean not null default true,
  updated_at    timestamptz not null default now()
);
insert into public.api_limits (op, daily_limit, monthly_limit) values
  ('search', 200, 2000), ('details', 300, 3000), ('photo', 1500, 15000), ('autocomplete', 1500, 15000)
on conflict do nothing;

-- Solo contadores agregados: ni IP, ni textos de búsqueda, ni coordenadas, ni identificadores de usuario.
create table if not exists public.api_usage_daily (
  day     date not null,
  op      text not null check (op in ('search', 'details', 'photo', 'autocomplete')),
  sku     text not null check (char_length(sku) between 1 and 80),
  calls   integer not null default 0,
  blocked integer not null default 0,
  errors  integer not null default 0,
  primary key (day, op, sku)
);

-- Limitador por actor: el cubo es un hash con sal secreta que cambia a diario (lo calcula la Edge Function), no una IP.
create table if not exists public.api_rate_buckets (
  bucket       text not null check (char_length(bucket) <= 80),
  window_start timestamptz not null,
  n            integer not null default 0,
  primary key (bucket, window_start)
);
create index if not exists api_rate_buckets_old_idx on public.api_rate_buckets (window_start);

alter table public.api_limits        enable row level security;
alter table public.api_usage_daily   enable row level security;
alter table public.api_rate_buckets  enable row level security;
revoke all on public.api_limits, public.api_usage_daily, public.api_rate_buckets from anon, authenticated;

-- Reserva atómica de una petición facturable. Un candado por operación evita que dos peticiones simultáneas sobrepasen el límite.
create or replace function public.api_consume(p_op text, p_sku text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare lim public.api_limits%rowtype; today int; month int;
begin
  perform pg_advisory_xact_lock(hashtextextended('api:' || p_op, 0));
  select * into lim from public.api_limits where op = p_op;
  if not found then raise exception 'unknown_op' using errcode = 'P0001'; end if;
  select coalesce(sum(calls), 0) into today from public.api_usage_daily where op = p_op and day = current_date;
  select coalesce(sum(calls), 0) into month from public.api_usage_daily where op = p_op and day >= date_trunc('month', current_date)::date;
  if not lim.enabled or today >= lim.daily_limit or month >= lim.monthly_limit then
    insert into public.api_usage_daily (day, op, sku, blocked) values (current_date, p_op, p_sku, 1)
      on conflict (day, op, sku) do update set blocked = api_usage_daily.blocked + 1;
    return case when not lim.enabled then 'disabled' when today >= lim.daily_limit then 'daily_limit' else 'monthly_limit' end;
  end if;
  insert into public.api_usage_daily (day, op, sku, calls) values (current_date, p_op, p_sku, 1)
    on conflict (day, op, sku) do update set calls = api_usage_daily.calls + 1;
  return 'ok';
end $$;

create or replace function public.api_record_error(p_op text, p_sku text) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.api_usage_daily (day, op, sku, errors) values (current_date, p_op, p_sku, 1)
    on conflict (day, op, sku) do update set errors = api_usage_daily.errors + 1;
$$;

-- Limitador de ritmo: true = permitido. Ventanas fijas; limpia las antiguas de paso.
create or replace function public.api_rate_hit(p_bucket text, p_window_seconds int, p_max int) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare ws timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds); c int;
begin
  delete from public.api_rate_buckets where window_start < now() - interval '1 day';
  insert into public.api_rate_buckets (bucket, window_start, n) values (p_bucket, ws, 1)
    on conflict (bucket, window_start) do update set n = api_rate_buckets.n + 1 returning n into c;
  return c <= p_max;
end $$;

-- Lectura para el panel «Consumo y costes» (solo admin).
create or replace function public.admin_usage_report(p_days int default 62)
returns table (day date, op text, sku text, calls int, blocked int, errors int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.assert_admin();
  return query select u.day, u.op, u.sku, u.calls, u.blocked, u.errors from public.api_usage_daily u
    where u.day >= current_date - least(greatest(p_days, 1), 400) order by u.day desc, u.op, u.sku;
end $$;

create or replace function public.admin_get_limits() returns setof public.api_limits
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.assert_admin();
  return query select * from public.api_limits order by op;
end $$;

create or replace function public.admin_set_limits(p_op text, p_daily int, p_monthly int, p_enabled boolean, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare old public.api_limits%rowtype;
begin
  perform public.assert_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required' using errcode = 'P0001'; end if;
  if p_monthly < p_daily then raise exception 'invalid_limits' using errcode = 'P0001'; end if;
  select * into old from public.api_limits where op = p_op for update;
  if not found then raise exception 'unknown_op' using errcode = 'P0001'; end if;
  update public.api_limits set daily_limit = p_daily, monthly_limit = p_monthly, enabled = p_enabled, updated_at = now() where op = p_op;
  insert into public.moderation_log (admin_id, action, reason, detail)
    values (auth.uid(), 'set_limits', btrim(p_reason), jsonb_build_object('op', p_op,
      'from', jsonb_build_object('daily', old.daily_limit, 'monthly', old.monthly_limit, 'enabled', old.enabled),
      'to', jsonb_build_object('daily', p_daily, 'monthly', p_monthly, 'enabled', p_enabled)));
end $$;

-- ===== Permisos de ejecución ===============================================================================================
-- Por defecto PostgreSQL da EXECUTE a PUBLIC: se retira y se concede solo a quien corresponde.
revoke all on function public.assert_admin() from public, anon, authenticated;
revoke all on function public.evidence_problems(text, jsonb, int) from public;
grant execute on function public.evidence_problems(text, jsonb, int) to authenticated;
revoke all on function public.admin_moderate_place(uuid, text, text, smallint) from public, anon;
revoke all on function public.admin_record_evidence(uuid, text, text, date, text, jsonb, text, boolean, text) from public, anon;
revoke all on function public.admin_resolve_report(uuid, text, text, boolean, text) from public, anon;
revoke all on function public.admin_save_settings(int, int, text) from public, anon;
revoke all on function public.admin_usage_report(int) from public, anon;
revoke all on function public.admin_get_limits() from public, anon;
revoke all on function public.admin_set_limits(text, int, int, boolean, text) from public, anon;
grant execute on function public.admin_moderate_place(uuid, text, text, smallint) to authenticated;
grant execute on function public.admin_record_evidence(uuid, text, text, date, text, jsonb, text, boolean, text) to authenticated;
grant execute on function public.admin_resolve_report(uuid, text, text, boolean, text) to authenticated;
grant execute on function public.admin_save_settings(int, int, text) to authenticated;
grant execute on function public.admin_usage_report(int) to authenticated;
grant execute on function public.admin_get_limits() to authenticated;
grant execute on function public.admin_set_limits(text, int, int, boolean, text) to authenticated;   -- dentro comprueban is_admin()

revoke all on function public.api_consume(text, text) from public, anon, authenticated;
revoke all on function public.api_record_error(text, text) from public, anon, authenticated;
revoke all on function public.api_rate_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.api_consume(text, text) to service_role;
grant execute on function public.api_record_error(text, text) to service_role;
grant execute on function public.api_rate_hit(text, int, int) to service_role;

commit;
