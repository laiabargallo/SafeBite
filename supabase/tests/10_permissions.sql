-- Pruebas de permisos (anon / authenticated / admin) de la migración 002. Se ejecuta con run_local.sh sobre una base local.
-- Cada comprobación imprime "ok:" o detiene el script con el motivo.
create schema t;
grant usage on schema t to anon, authenticated;

create function t.ok(descr text, q text) returns void language plpgsql as $$
begin
  execute q;
  raise notice 'ok: %', descr;
exception when others then
  raise exception 'FALLO (debía poder): % -> % [%]', descr, sqlerrm, sqlstate;
end $$;

create function t.denied(descr text, q text) returns void language plpgsql as $$
declare done boolean := false;
begin
  begin
    execute q; done := true;
  exception when others then
    raise notice 'ok (denegado): % -> %', descr, sqlerrm;
  end;
  if done then raise exception 'FALLO (debía denegarse): %', descr; end if;
end $$;

create function t.count(descr text, q text, expected int) returns void language plpgsql as $$
declare n int;
begin
  execute 'select count(*) from (' || q || ') x' into n;
  if n <> expected then raise exception 'FALLO: % -> esperaba % filas y hay %', descr, expected, n; end if;
  raise notice 'ok: % (% filas)', descr, n;
end $$;

-- /!\ helper para "UPDATE/DELETE afecta a 0 filas" (RLS filtra en silencio)
create function t.affects(descr text, q text, expected int) returns void language plpgsql as $$
declare n int;
begin
  execute q; get diagnostics n = row_count;
  if n <> expected then raise exception 'FALLO: % -> esperaba % filas afectadas y fueron %', descr, expected, n; end if;
  raise notice 'ok: % (% filas afectadas)', descr, n;
end $$;
grant execute on all functions in schema t to anon, authenticated;

-- Datos de partida (superusuario) ---------------------------------------------------------------
insert into public.places (id, user_id, name, lat, lng, level, status) values
 ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'A aprobado', 41.38, 2.17, 1, 'approved'),
 ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'B pendiente', 41.39, 2.18, 2, 'pending'),
 ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000b2', 'C aprobado', 41.40, 2.19, 3, 'approved'),
 ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000b2', 'D aprobado', 41.41, 2.19, 1, 'approved'),
 ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000b2', 'E aprobado', 41.42, 2.19, 1, 'approved'),
 ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-0000000000b2', 'F aprobado', 41.43, 2.19, 1, 'approved'),
 ('10000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000b2', 'G aprobado', 41.44, 2.19, 1, 'approved');

insert into public.place_evidence (place_id, basis, source, checked_at, url, features) values
 ('10000000-0000-0000-0000-000000000001', 'venue_declared', 'official_site', current_date - 10, 'https://ejemplo.test/a',
  '{"exclusiveKitchen":"unknown","separateArea":"yes","separateUtensils":"yes","dedicatedFryer":"no","separateStorage":"unknown","staffTraining":"unknown","crossContactProtocol":"unknown"}'),
 ('10000000-0000-0000-0000-000000000002', 'venue_declared', 'other', current_date - 5, null,
  '{"exclusiveKitchen":"unknown","separateArea":"unknown","separateUtensils":"unknown","dedicatedFryer":"unknown","separateStorage":"unknown","staffTraining":"unknown","crossContactProtocol":"unknown"}');

\set ADMIN '{"sub":"00000000-0000-0000-0000-0000000000a1","email":"admin@test.local"}'
\set ANA   '{"sub":"00000000-0000-0000-0000-0000000000b1","email":"ana@test.local"}'
\set BEA   '{"sub":"00000000-0000-0000-0000-0000000000b2","email":"bea@test.local"}'
\set FEAT  '{"exclusiveKitchen":"no","separateArea":"yes","separateUtensils":"yes","dedicatedFryer":"yes","separateStorage":"unknown","staffTraining":"yes","crossContactProtocol":"unknown"}'

-- ============ ANÓNIMO ============
select set_config('request.jwt.claims', '', false);
set role anon;
select t.count('anon ve solo locales aprobados', 'select 1 from public.places', 6);
select t.count('anon ve la evidencia de locales aprobados, no la de pendientes', 'select 1 from public.place_evidence', 1);
select t.count('anon lee la configuración', 'select 1 from public.app_settings', 1);
select t.denied('anon no inserta evidencia', $q$insert into public.place_evidence (place_id, basis, source, checked_at, features) values ('10000000-0000-0000-0000-000000000001','venue_declared','other',current_date,'{}')$q$);
select t.denied('anon no reporta', $q$insert into public.place_reports (place_id, reason) values ('10000000-0000-0000-0000-000000000001','closed')$q$);
select t.denied('anon no lee reportes', 'select * from public.place_reports');
select t.denied('anon no lee el registro de moderación', 'select * from public.moderation_log');
select t.denied('anon no escribe en el registro', $q$insert into public.moderation_log (action, reason) values ('other','prueba')$q$);
select t.denied('anon no cambia la configuración', 'update public.app_settings set review_days = 90');
select t.denied('anon no borra evidencia', 'delete from public.place_evidence');

-- ============ USUARIA CON CUENTA (ana) ============
reset role;
select set_config('request.jwt.claims', :'ANA', false);
set role authenticated;
select t.count('ana ve aprobados + su pendiente', 'select 1 from public.places', 7);
select t.count('ana no ve la evidencia del pendiente de otra persona', 'select 1 from public.place_evidence', 1);
select t.ok('ana reporta un local aprobado', $q$insert into public.place_reports (place_id, reason, details) values ('10000000-0000-0000-0000-000000000001','closed','Parece cerrado desde hace semanas')$q$);
select t.denied('segundo reporte del mismo local el mismo día', $q$insert into public.place_reports (place_id, reason) values ('10000000-0000-0000-0000-000000000001','other')$q$);
select t.denied('no se reporta un local pendiente', $q$insert into public.place_reports (place_id, reason) values ('10000000-0000-0000-0000-000000000002','closed')$q$);
select t.denied('motivo no válido', $q$insert into public.place_reports (place_id, reason) values ('10000000-0000-0000-0000-000000000003','spam')$q$);
select t.denied('enlaces en el texto', $q$insert into public.place_reports (place_id, reason, details) values ('10000000-0000-0000-0000-000000000003','other','mira https://spam.test')$q$);
select t.denied('texto demasiado largo', format($q$insert into public.place_reports (place_id, reason, details) values ('10000000-0000-0000-0000-000000000003','other',%L)$q$, repeat('x', 501)));
select t.ok('quien intenta crear un reporte ya resuelto: la base lo deja como open', $q$insert into public.place_reports (place_id, reason, status) values ('10000000-0000-0000-0000-000000000007','other','accepted')$q$);
select t.ok('reporte con otro reporter_id: se fuerza el suyo', $q$insert into public.place_reports (place_id, reason, reporter_id) values ('10000000-0000-0000-0000-000000000003','wrong_info','00000000-0000-0000-0000-0000000000b2')$q$);
select t.ok('4.º reporte', $q$insert into public.place_reports (place_id, reason) values ('10000000-0000-0000-0000-000000000004','menu_changed')$q$);
select t.ok('5.º reporte', $q$insert into public.place_reports (place_id, reason) values ('10000000-0000-0000-0000-000000000005','protocol_changed')$q$);
select t.denied('6.º reporte en 24 h (límite diario)', $q$insert into public.place_reports (place_id, reason) values ('10000000-0000-0000-0000-000000000006','adverse')$q$);
select t.count('ana no puede leer reportes (cola privada)', 'select 1 from public.place_reports', 0);
select t.affects('ana no puede resolver reportes', $q$update public.place_reports set status = 'dismissed'$q$, 0);
select t.denied('ana no cambia el texto del reporte', $q$update public.place_reports set details = 'otro'$q$);
select t.denied('ana no escribe evidencia', $q$insert into public.place_evidence (place_id, basis, source, checked_at, features) values ('10000000-0000-0000-0000-000000000001','safebite_checked','visit',current_date,'{}')$q$);
select t.denied('ana no escribe en el registro', $q$insert into public.moderation_log (action, reason) values ('verify','prueba')$q$);
select t.count('ana no lee el registro', 'select 1 from public.moderation_log', 0);
select t.affects('ana no verifica ni modifica locales', $q$update public.places set verified = true, level = 3$q$, 0);
select t.affects('ana no cambia la configuración', 'update public.app_settings set review_days = 30', 0);
select t.denied('ana no cambia columnas no concedidas', 'update public.app_settings set id = id');
select t.ok('ana propone un local con google_place_id', $q$insert into public.places (name, lat, lng, level, google_place_id, needs_review) values ('Propuesta ana', 41.5, 2.1, 0, 'ChIJabcdefghijklmnop', true)$q$);
select t.denied('ana propone con verified = true', $q$insert into public.places (name, lat, lng, level, verified) values ('Falso', 41.5, 2.1, 1, true)$q$);
select t.denied('google_place_id con formato inválido', $q$insert into public.places (name, lat, lng, level, google_place_id) values ('X', 41.5, 2.1, 1, 'no valido!')$q$);

-- ============ OTRA USUARIA (bea) ============
reset role;
select set_config('request.jwt.claims', :'BEA', false);
set role authenticated;
select t.denied('mismo google_place_id: no se duplica', $q$insert into public.places (name, lat, lng, level, google_place_id) values ('Otra', 41.5, 2.1, 1, 'ChIJabcdefghijklmnop')$q$);
select t.count('bea no ve el pendiente de ana', $q$select 1 from public.places where name = 'Propuesta ana'$q$, 0);
select t.count('bea no ve reportes de ana', 'select 1 from public.place_reports', 0);

-- ============ ADMINISTRADORA ============
reset role;
select set_config('request.jwt.claims', :'ADMIN', false);
set role authenticated;
select t.count('admin ve todos los reportes', 'select 1 from public.place_reports', 5);
select t.count('admin ve toda la evidencia (también la de pendientes)', 'select 1 from public.place_evidence', 2);
select t.count('el reporte "accepted" de ana se guardó como open', $q$select 1 from public.place_reports where place_id = '10000000-0000-0000-0000-000000000007' and status = 'open'$q$, 1);
select t.ok('admin resuelve un reporte', $q$update public.place_reports set status = 'accepted', resolution_note = 'confirmado' where place_id = '10000000-0000-0000-0000-000000000001'$q$);
select t.count('resolved_by y resolved_at los pone la base de datos', $q$select 1 from public.place_reports where status = 'accepted' and resolved_by = '00000000-0000-0000-0000-0000000000a1' and resolved_at is not null$q$, 1);
select t.denied('ni la admin edita el contenido del reporte', $q$update public.place_reports set details = 'reescrito'$q$);
select t.ok('admin añade una comprobación de SafeBite', format($q$insert into public.place_evidence (place_id, basis, source, checked_at, url, features, observations, created_by) values ('10000000-0000-0000-0000-000000000001','safebite_checked','visit',current_date,'https://ejemplo.test/doc',%L::jsonb,'Visita y carta revisada', auth.uid())$q$, :'FEAT'));
select t.denied('created_by falsificado', format($q$insert into public.place_evidence (place_id, basis, source, checked_at, url, features, created_by) values ('10000000-0000-0000-0000-000000000001','venue_declared','other',current_date,'https://x.test/a',%L::jsonb,'00000000-0000-0000-0000-0000000000b1')$q$, :'FEAT'));
select t.denied('característica con valor no permitido', $q$insert into public.place_evidence (place_id, basis, source, checked_at, features, created_by) values ('10000000-0000-0000-0000-000000000001','venue_declared','other',current_date,'{"exclusiveKitchen":"maybe","separateArea":"yes","separateUtensils":"yes","dedicatedFryer":"yes","separateStorage":"yes","staffTraining":"yes","crossContactProtocol":"yes"}', auth.uid())$q$);
select t.denied('falta una característica', $q$insert into public.place_evidence (place_id, basis, source, checked_at, features, created_by) values ('10000000-0000-0000-0000-000000000001','venue_declared','other',current_date,'{"exclusiveKitchen":"yes"}', auth.uid())$q$);
select t.denied('comprobación de SafeBite sin web ni observación', format($q$insert into public.place_evidence (place_id, basis, source, checked_at, features, created_by) values ('10000000-0000-0000-0000-000000000001','safebite_checked','visit',current_date,%L::jsonb, auth.uid())$q$, :'FEAT'));
select t.denied('fecha de comprobación futura', format($q$insert into public.place_evidence (place_id, basis, source, checked_at, url, features, created_by) values ('10000000-0000-0000-0000-000000000001','venue_declared','other',current_date + 30,'https://x.test/a',%L::jsonb, auth.uid())$q$, :'FEAT'));
select t.denied('url sin http(s)', format($q$insert into public.place_evidence (place_id, basis, source, checked_at, url, features, created_by) values ('10000000-0000-0000-0000-000000000001','venue_declared','other',current_date,'javascript:alert(1)',%L::jsonb, auth.uid())$q$, :'FEAT'));
select t.denied('la evidencia no se modifica (historial)', $q$update public.place_evidence set observations = 'cambiada'$q$);
select t.denied('la evidencia no se borra', 'delete from public.place_evidence');
select t.ok('admin registra su decisión', $q$insert into public.moderation_log (action, place_id, place_name, reason) values ('verify','10000000-0000-0000-0000-000000000001','A aprobado','Visita y documento revisados')$q$);
select t.count('el registro guarda el id de la admin', $q$select 1 from public.moderation_log where admin_id = '00000000-0000-0000-0000-0000000000a1'$q$, 1);
select t.denied('decisión sin motivo', $q$insert into public.moderation_log (action, reason) values ('approve','  ')$q$);
select t.denied('admin_id falsificado', $q$insert into public.moderation_log (action, reason, admin_id) values ('approve','motivo válido','00000000-0000-0000-0000-0000000000b1')$q$);
select t.denied('el registro no se edita', $q$update public.moderation_log set reason = 'otro motivo'$q$);
select t.denied('el registro no se borra', 'delete from public.moderation_log');
select t.ok('admin cambia el periodo de caducidad', 'update public.app_settings set review_days = 90, updated_at = now()');
select t.denied('periodo fuera de rango', 'update public.app_settings set review_days = 5');
select t.ok('admin marca pendiente de revisión', $q$update public.places set needs_review = true where id = '10000000-0000-0000-0000-000000000001'$q$);
select t.count('el pendiente de ana conserva needs_review = false (lo puso un trigger)', $q$select 1 from public.places where name = 'Propuesta ana' and not needs_review$q$, 1);
select t.ok('admin borra un local: la evidencia y los reportes se van con él, el registro se conserva', $q$delete from public.places where id = '10000000-0000-0000-0000-000000000001'$q$);
select t.count('la evidencia del local borrado ya no existe', $q$select 1 from public.place_evidence where place_id = '10000000-0000-0000-0000-000000000001'$q$, 0);
select t.count('el registro sigue (con place_id nulo)', $q$select 1 from public.moderation_log where place_id is null and place_name = 'A aprobado'$q$, 1);

reset role;
\echo PERMISOS OK
