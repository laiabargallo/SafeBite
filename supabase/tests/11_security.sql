-- Pruebas de la migración 003: privacidad, RPC atómicas, antispam y control de consumo. Se ejecuta tras 10_permissions.sql (helpers t.*).
grant usage on schema t to service_role;
grant execute on all functions in schema t to service_role;

insert into public.places (id, user_id, name, lat, lng, level, status) values
 ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'Nivel2', 41.1, 2.1, 2, 'approved'),
 ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'Nivel3', 41.2, 2.1, 3, 'approved'),
 ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000b1', 'Pendiente3', 41.3, 2.1, 1, 'pending');

\set ADMIN '{"sub":"00000000-0000-0000-0000-0000000000a1","email":"admin@test.local"}'
\set ANA   '{"sub":"00000000-0000-0000-0000-0000000000b1","email":"ana@test.local"}'
\set GOOD2 '{"exclusiveKitchen":"no","separateArea":"yes","separateUtensils":"yes","dedicatedFryer":"no","separateStorage":"unknown","staffTraining":"yes","crossContactProtocol":"unknown"}'
\set GOOD3 '{"exclusiveKitchen":"yes","separateArea":"unknown","separateUtensils":"unknown","dedicatedFryer":"unknown","separateStorage":"unknown","staffTraining":"yes","crossContactProtocol":"yes"}'
\set EMPTY '{"exclusiveKitchen":"unknown","separateArea":"unknown","separateUtensils":"unknown","dedicatedFryer":"unknown","separateStorage":"unknown","staffTraining":"unknown","crossContactProtocol":"unknown"}'

-- ============ PRIVACIDAD ============
select set_config('request.jwt.claims', '', false);
set role anon;
select t.denied('anon no lee places.user_id', 'select user_id from public.places');
select t.denied('anon no hace select *', 'select * from public.places');
select t.ok('anon lee las columnas públicas', 'select id, name, level, verified, needs_review from public.places');
select t.denied('anon no lee place_evidence.created_by', 'select created_by from public.place_evidence');
select t.ok('anon lee la evidencia pública', 'select id, place_id, basis, features from public.place_evidence');
select t.denied('anon no ejecuta RPC de moderación', $q$select public.admin_moderate_place('20000000-0000-0000-0000-000000000001','approve','motivo ok')$q$);
select t.denied('anon no ve el consumo', 'select * from public.api_usage_daily');
select t.denied('anon no llama a api_consume', $q$select public.api_consume('search','x')$q$);

reset role;
select set_config('request.jwt.claims', :'ANA', false);
set role authenticated;
select t.denied('ana no lee user_id de nadie (ni el suyo)', 'select user_id from public.places');
select t.denied('ana no lee created_by', 'select created_by from public.place_evidence');
select t.denied('ana no ejecuta admin_moderate_place', $q$select public.admin_moderate_place('20000000-0000-0000-0000-000000000001','approve','motivo ok')$q$);
select t.denied('ana no ejecuta admin_record_evidence', format($q$select public.admin_record_evidence('20000000-0000-0000-0000-000000000001','safebite_checked','visit',current_date,'https://x.test/a',%L::jsonb,'Visita realizada',true,'motivo ok')$q$, :'GOOD2'));
select t.denied('ana no lee el consumo', 'select * from public.api_usage_daily');
select t.denied('ana no ve los límites por la tabla', 'select * from public.api_limits');
select t.denied('ana no usa admin_usage_report', 'select * from public.admin_usage_report(30)');
select t.denied('ana no cambia límites', $q$select public.admin_set_limits('search',1,1,true,'motivo ok')$q$);
select t.denied('ana no llama a api_consume', $q$select public.api_consume('search','x')$q$);
select t.denied('ana no hace UPDATE directo en places', $q$update public.places set level = 3$q$);
select t.denied('ana no hace DELETE directo en places', $q$delete from public.places$q$);

-- ============ ANTISPAM DE PROPUESTAS ============
select t.ok('ana propone 1', $q$insert into public.places (name, lat, lng, level) values ('P1', 41.5, 2.1, 1)$q$);
select t.ok('ana propone 2', $q$insert into public.places (name, lat, lng, level) values ('P2', 41.5, 2.1, 1)$q$);
-- ya tiene 1 pendiente de 10_permissions + 2 ahora + la inicial 'Pendiente3' de este fichero y 'Propuesta ana'
reset role;
update public.places set status = 'approved' where user_id = '00000000-0000-0000-0000-0000000000b1' and status = 'pending' and name in ('P1', 'P2');
select set_config('request.jwt.claims', :'ANA', false);
set role authenticated;
-- en 24 h ana ya acumula 7 propuestas (sembradas + las de arriba): caben 3 más y la 11.ª se rechaza
do $$ begin for i in 1..3 loop insert into public.places (name, lat, lng, level) values ('M' || i, 41.5, 2.1, 1); end loop; end $$;
select t.denied('ana supera 10 propuestas en 24 h', $q$insert into public.places (name, lat, lng, level) values ('Exceso', 41.5, 2.1, 1)$q$);

-- ============ MODERACIÓN ATÓMICA ============
reset role;
select set_config('request.jwt.claims', :'ADMIN', false);
set role authenticated;
select t.denied('sin motivo', $q$select public.admin_moderate_place('20000000-0000-0000-0000-000000000001','set_level','  ',3::smallint)$q$);
select t.denied('acción inválida', $q$select public.admin_moderate_place('20000000-0000-0000-0000-000000000001','explode','motivo ok')$q$);
select t.denied('nivel inválido', $q$select public.admin_moderate_place('20000000-0000-0000-0000-000000000001','set_level','motivo ok',9::smallint)$q$);
select t.denied('local inexistente', $q$select public.admin_moderate_place('99999999-0000-0000-0000-000000000001','approve','motivo ok')$q$);
select t.count('los intentos fallidos no dejan registro', $q$select 1 from public.moderation_log where reason = 'motivo ok' or reason = '  '$q$, 0);
select t.ok('admin cambia nivel', $q$select public.admin_moderate_place('20000000-0000-0000-0000-000000000001','set_level','Se corrige el nivel',1::smallint)$q$);
select t.count('cambio y registro juntos', $q$select 1 from public.places p where p.id = '20000000-0000-0000-0000-000000000001' and p.level = 1$q$, 1);
select t.count('registro con admin_id y detalle', $q$select 1 from public.moderation_log where action = 'set_level' and admin_id = '00000000-0000-0000-0000-0000000000a1' and (detail->>'from_level')::int = 2$q$, 1);
select t.ok('pedir revisión', $q$select public.admin_moderate_place('20000000-0000-0000-0000-000000000001','request_review','Caducó la carta')$q$);
select t.count('needs_review activo', $q$select 1 from public.places where id = '20000000-0000-0000-0000-000000000001' and needs_review$q$, 1);

-- evidencia suficiente para verificar
select t.denied('verificar con todo desconocido', format($q$select public.admin_record_evidence('20000000-0000-0000-0000-000000000001','safebite_checked','visit',current_date,'https://x.test/a',%L::jsonb,'Visita realizada',true,'motivo ok')$q$, :'EMPTY'));
select t.denied('verificar con basis declarado', format($q$select public.admin_record_evidence('20000000-0000-0000-0000-000000000001','venue_declared','other',current_date,'https://x.test/a',%L::jsonb,'Visita realizada',true,'motivo ok')$q$, :'GOOD2'));
select t.denied('nivel 3 sin cocina exclusiva', format($q$select public.admin_record_evidence('20000000-0000-0000-0000-000000000002','safebite_checked','visit',current_date,'https://x.test/a',%L::jsonb,'Visita realizada',true,'motivo ok')$q$, :'GOOD2'));
select t.count('nada se guardó en los intentos denegados', $q$select 1 from public.place_evidence where place_id in ('20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002')$q$, 0);
select t.ok('guardar parcial no verifica', format($q$select public.admin_record_evidence('20000000-0000-0000-0000-000000000001','safebite_checked','visit',current_date,'https://x.test/a',%L::jsonb,'Visita parcial realizada',false,'Comprobación parcial')$q$, :'EMPTY'));
select t.count('sigue sin verificar y se registra como add_evidence', $q$select 1 from public.places p, public.moderation_log l where p.id = '20000000-0000-0000-0000-000000000001' and not p.verified and l.action = 'add_evidence' and l.place_id = p.id$q$, 1);
select t.ok('verificar nivel 1 con evidencia suficiente', format($q$select public.admin_record_evidence('20000000-0000-0000-0000-000000000001','safebite_checked','visit',current_date,'https://x.test/a',%L::jsonb,'Visita realizada y carta revisada',true,'Verificado tras visita')$q$, :'GOOD2'));
select t.count('verificado, needs_review limpio y log verify', $q$select 1 from public.places p, public.moderation_log l where p.id = '20000000-0000-0000-0000-000000000001' and p.verified and not p.needs_review and l.action = 'verify' and l.place_id = p.id$q$, 1);
select t.ok('nivel 3 con cocina exclusiva', format($q$select public.admin_record_evidence('20000000-0000-0000-0000-000000000002','safebite_checked','visit',current_date,'https://x.test/a',%L::jsonb,'Visita realizada y cocina exclusiva',true,'Verificado tras visita')$q$, :'GOOD3'));

-- reportes y ajustes
select t.ok('aceptar reporte pidiendo revisión', $q$select public.admin_resolve_report((select id from public.place_reports where status = 'open' limit 1),'accepted','confirmado',true,'Se revisa el local')$q$);
select t.count('el reporte aceptado deja log report_accept', $q$select 1 from public.moderation_log where action = 'report_accept'$q$, 1);
select t.denied('estado de reporte inválido', $q$select public.admin_resolve_report((select id from public.place_reports where status = 'open' limit 1),'hacked',null,false,'motivo ok')$q$);
select t.ok('guardar ajustes', $q$select public.admin_save_settings(120, 20, 'Se acorta el periodo')$q$);
select t.count('ajustes guardados y log', $q$select 1 from public.app_settings s, public.moderation_log l where s.review_days = 120 and l.action = 'set_settings'$q$, 1);
select t.denied('ajustes fuera de rango siguen bloqueados', $q$select public.admin_save_settings(5, 20, 'motivo ok')$q$);
select t.denied('admin tampoco hace UPDATE directo', $q$update public.places set level = 0 where id = '20000000-0000-0000-0000-000000000002'$q$);
select t.denied('admin tampoco inserta evidencia directa', $q$insert into public.place_evidence (place_id, basis, source, checked_at, url, features) values ('20000000-0000-0000-0000-000000000002','venue_declared','other',current_date,'https://x.test/a','{}')$q$);
select t.denied('admin tampoco inserta en el registro directamente', $q$insert into public.moderation_log (action, reason) values ('other','motivo ok')$q$);
select t.ok('borrar local por RPC: se anota y se conserva el nombre', $q$select public.admin_moderate_place('20000000-0000-0000-0000-000000000003','delete','Local duplicado')$q$);
select t.count('log de borrado sin place_id', $q$select 1 from public.moderation_log where action = 'delete' and place_id is null and place_name = 'Pendiente3'$q$, 1);

-- ============ CONTROL DE CONSUMO ============
select t.ok('admin ajusta un límite', $q$select public.admin_set_limits('search', 3, 5, true, 'Límite de pruebas')$q$);
select t.denied('mensual menor que diario', $q$select public.admin_set_limits('search', 10, 5, true, 'motivo ok')$q$);
select t.denied('operación desconocida', $q$select public.admin_set_limits('hack', 1, 1, true, 'motivo ok')$q$);
select t.count('admin lee los límites', 'select 1 from public.admin_get_limits()', 4);
select t.count('el cambio de límites queda registrado', $q$select 1 from public.moderation_log where action = 'set_limits'$q$, 1);

reset role;
set role service_role;
select t.ok('1.ª reserva', $q$select public.api_consume('search','places.text_search.pro')$q$);
select t.ok('2.ª reserva', $q$select public.api_consume('search','places.text_search.pro')$q$);
select t.ok('3.ª reserva', $q$select public.api_consume('search','places.text_search.essentials')$q$);
do $$ declare r text; begin
  r := public.api_consume('search', 'places.text_search.pro');
  if r <> 'daily_limit' then raise exception 'FALLO: esperaba daily_limit y fue %', r; end if;
  raise notice 'ok: 4.ª reserva bloqueada (%)', r;
end $$;
select t.ok('registra un error', $q$select public.api_record_error('search','places.text_search.pro')$q$);
select t.ok('otra operación no se ve afectada', $q$select public.api_consume('details','places.details.pro')$q$);
do $$ declare r text; begin
  r := public.api_consume('hack', 'x');
exception when others then raise notice 'ok (denegado): operación desconocida'; end $$;
do $$ declare a boolean; b boolean; c boolean; begin
  a := public.api_rate_hit('t', 60, 2); b := public.api_rate_hit('t', 60, 2); c := public.api_rate_hit('t', 60, 2);
  if not (a and b and not c) then raise exception 'FALLO: limitador %,%,%', a, b, c; end if;
  raise notice 'ok: limitador por ventana (permite 2, bloquea la 3.ª)';
end $$;
select t.denied('service_role no puede leer datos de moderación', 'select * from public.moderation_log');
reset role;

reset role;
select set_config('request.jwt.claims', :'ADMIN', false);
set role authenticated;
select t.count('informe de consumo (admin)', $q$select 1 from public.admin_usage_report(30) where op = 'search'$q$, 2);
reset role;
\echo SEGURIDAD OK
