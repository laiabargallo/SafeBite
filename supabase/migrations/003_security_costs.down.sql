-- SafeBite · Reversión de la migración 003. Deshazla ANTES de la 002.
-- Se niega si hay contadores de consumo o límites modificados (son datos de control): copia y, si quieres borrar, `set app.force_down = 'on';`.
-- Devuelve los permisos directos de la 002 (y con ellos la exposición de user_id/created_by) y los triggers de la 002.
begin;

do $$
begin
  if coalesce(current_setting('app.force_down', true), '') <> 'on' and (select count(*) from public.api_usage_daily) > 0 then
    raise exception 'Hay datos de consumo en api_usage_daily. Cópialos o ejecuta antes: set app.force_down = ''on'';';
  end if;
  if exists (select 1 from public.moderation_log where action = 'set_limits') and coalesce(current_setting('app.force_down', true), '') <> 'on' then
    raise exception 'El registro de moderación contiene decisiones set_limits. Cópialas o ejecuta antes: set app.force_down = ''on'';';
  end if;
end $$;

drop function if exists public.api_consume(text, text);
drop function if exists public.api_record_error(text, text);
drop function if exists public.api_rate_hit(text, int, int);
drop function if exists public.admin_usage_report(int);
drop function if exists public.admin_get_limits();
drop function if exists public.admin_set_limits(text, int, int, boolean, text);
drop table if exists public.api_rate_buckets;
drop table if exists public.api_usage_daily;
drop table if exists public.api_limits;

drop function if exists public.admin_moderate_place(uuid, text, text, smallint);
drop function if exists public.admin_record_evidence(uuid, text, text, date, text, jsonb, text, boolean, text);
drop function if exists public.admin_resolve_report(uuid, text, text, boolean, text);
drop function if exists public.admin_save_settings(int, int, text);
drop function if exists public.evidence_problems(text, jsonb, int);
drop function if exists public.assert_admin();

delete from public.moderation_log where action = 'set_limits' and coalesce(current_setting('app.force_down', true), '') = 'on';
alter table public.moderation_log drop constraint if exists moderation_log_action_check;
alter table public.moderation_log add constraint moderation_log_action_check check (action in
  ('approve', 'reject', 'delete', 'set_level', 'verify', 'unverify', 'add_evidence', 'request_review', 'clear_review',
   'report_accept', 'report_dismiss', 'report_reviewing', 'set_settings', 'other'));

-- Permisos de la 002
grant select on public.places to anon, authenticated;
grant update, delete on public.places to authenticated;
grant select on public.place_evidence to anon, authenticated;
grant insert on public.place_evidence to authenticated;
grant update (status, resolution_note) on public.place_reports to authenticated;
grant update (review_days, warn_days, updated_at) on public.app_settings to authenticated;
grant insert on public.moderation_log to authenticated;
grant usage on sequence public.moderation_log_id_seq to authenticated;

-- Triggers de la 002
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

commit;
