# Migraciones de SafeBite (Supabase)

Ninguna migración está aplicada. **Esta rama no ha tocado la base de datos de producción.** Aplícalas tú, en este orden, en *Supabase → SQL Editor*.

| Archivo | Qué hace | Reversión |
|---|---|---|
| `schema.sql` | Esquema base (ya aplicado en producción) | — |
| `migrations/001_classification_model.sql` | Nivel 0, `verified_at`/`verification_note`/`origin`, desmarca «verificados» sin evidencia | `001_…down.sql` (se niega si hay locales de nivel 0) |
| `migrations/002_verification_reports.sql` | `places.google_place_id` (único) y `needs_review`; tablas `app_settings`, `place_evidence`, `place_reports`, `moderation_log`; RLS, restricciones, índices y triggers | `002_…down.sql` (se niega si hay datos; `set app.force_down='on'` para forzar) |

| `migrations/003_security_costs.sql` | Privacidad por columnas (`user_id`, `created_by`), **RPC de moderación atómicas** (cambio + registro en una transacción), evidencia suficiente para verificar, antispam sin carreras, tablas y RPC de **control de consumo** de la API de Google | `003_…down.sql` (se niega si hay contadores o decisiones `set_limits`; `set app.force_down='on'` para forzar) |

**La 003 y esta versión del cliente van juntas**: el panel de moderación ya no escribe en las tablas, solo llama a las RPC de la 003 (sin ella muestra «Falta aplicar la migración 003»). La web pública (lectura y propuestas) funciona igual con o sin 003. Orden: 001 → 002 → 003; reversión: 003 → 002 → 001.

La app funciona con cualquiera de los estados: sin 001 ni 002, con 001, con 001+002 (detecta las tablas que faltan y degrada: sin evidencia, sin avisos, periodo de 180 días por defecto).

## 1. Antes de aplicar: comprobaciones sobre el esquema REAL
No he podido ver la base real. Ejecuta esto y compáralo con lo esperado antes de nada:

```sql
-- a) 001 aplicada (debe devolver 4 filas)
select column_name from information_schema.columns
 where table_schema='public' and table_name='places'
   and column_name in ('verified_at','verification_note','origin','legacy_verified');
-- b) is_admin() existe y NO contiene TU_EMAIL
select prosrc from pg_proc where proname='is_admin';
-- c) políticas actuales de places
select policyname, cmd, roles from pg_policies where schemaname='public' and tablename='places';
-- d) tablas con nombres que chocarían
select table_name from information_schema.tables where table_schema='public'
 and table_name in ('app_settings','place_evidence','place_reports','moderation_log');   -- esperado: 0 filas
-- e) duplicados que impedirían el índice único (no hay google_place_id aún: no aplica)
select count(*) from public.places;      -- anota el total para comparar después
```
Si (a) no devuelve 4 filas, aplica primero la 001. Si (d) devuelve filas, **no continúes**: hay que renombrar.

## 2. Copia de seguridad (antes de cada migración)
1. Supabase → *Database → Backups* (planes de pago: copia diaria / PITR). Anota la hora.
2. Copia lógica de lo que se toca:
   ```bash
   pg_dump "$DATABASE_URL" --data-only --table=public.places > places_backup_$(date +%F).sql
   ```
   (`DATABASE_URL` está en *Project settings → Database*; no la pegues en ningún chat ni repositorio.) Alternativa sin consola: *Table Editor → places → Export to CSV*.
3. Aplica primero en un **proyecto Supabase de pruebas** (o una rama de Supabase) con una copia de los datos y ejecuta las comprobaciones del punto 4.

## 3. Aplicar
Pega el `.sql` en el SQL Editor y ejecútalo (cada archivo va en una transacción: si algo falla, no queda a medias; son además idempotentes). Cambia `TU_EMAIL` solo si ejecutas `schema.sql` desde cero.

## 4. Verificar después
```sql
select count(*) from public.places;                       -- igual que antes
select count(*) from public.place_evidence;               -- 0: nada se migra como «comprobado»
select tablename, rowsecurity from pg_tables where schemaname='public'
 and tablename in ('app_settings','place_evidence','place_reports','moderation_log');   -- rowsecurity = true en las 4
select grantee, table_name, privilege_type from information_schema.role_table_grants
 where table_schema='public' and table_name in ('place_evidence','place_reports','moderation_log') order by 2,1,3;
```
Esperado: `anon` solo `SELECT` en `place_evidence` y `app_settings`; `authenticated` sin `UPDATE`/`DELETE` en `place_evidence` ni `moderation_log`.
Prueba rápida desde la web: sin sesión → ver la ficha de un local; con una cuenta normal → «Informar de un problema» funciona y **no** aparece el botón «Moderar»; con la admin → panel completo.

### Comprobaciones adicionales tras la 003
```sql
-- nadie salvo service_role ejecuta las funciones de consumo (esperado: solo service_role en las 3 filas)
select p.proname, r.rolname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  cross join pg_roles r where n.nspname='public' and p.proname in ('api_consume','api_record_error','api_rate_hit')
  and has_function_privilege(r.oid, p.oid, 'execute') and r.rolname in ('anon','authenticated','service_role');
-- anon/authenticated no leen identificadores (esperado: false, false)
select has_column_privilege('anon','public.places','user_id','select'), has_column_privilege('authenticated','public.place_evidence','created_by','select');
-- sin escrituras directas (esperado: todo false)
select has_table_privilege('authenticated','public.places','update'), has_table_privilege('authenticated','public.places','delete'),
       has_table_privilege('authenticated','public.place_evidence','insert'), has_table_privilege('authenticated','public.moderation_log','insert');
select tablename, rowsecurity from pg_tables where schemaname='public' and tablename in ('api_limits','api_usage_daily','api_rate_buckets');  -- true ×3
```
Prueba funcional (proyecto de pruebas): con la cuenta admin, cambiar un nivel desde el panel → aparece en *Historial*; con una cuenta normal, el botón «Moderar» no aparece y la RPC responde `forbidden`.

## 5. Pruebas automáticas de permisos (en local, no tocan Supabase)
```bash
bash supabase/tests/run_local.sh
```
Levanta un PostgreSQL desechable, simula `anon`/`authenticated`/`service_role`/`auth.uid()`/`auth.jwt()` y ejecuta: esquema base → 001 → 002 → 002 otra vez (idempotencia) → **66 comprobaciones de permisos de la 002** → **003** (+ idempotencia) → **~64 comprobaciones de la 003** (privacidad por columnas, RPC atómicas y su registro, evidencia insuficiente, antispam, límites de consumo, limitador) → **concurrencia de `api_consume`: 30 clientes en paralelo con límite 5 deben conseguir exactamente 5** → down de 003 (se niega con datos) → down forzado → 003 otra vez → down limpio → down de 002 → down de 001. Salida final: `TODO OK`.
También corre en CI (`.github/workflows/ci.yml`, trabajo «database»), que **nunca despliega**.

**Diferencias con Supabase real** (detalle en `docs/architecture-security.md` §5): el stub no incluye los privilegios por defecto de Supabase ni PostgREST/GoTrue; por eso las migraciones revocan/conceden todo de forma explícita y conviene repetir las comprobaciones de arriba en un proyecto de pruebas.
Qué cubre: lectura pública solo de lo aprobado; la cola de avisos y el registro son privados; los límites (5/día, 1 por local y día, 20 abiertos) y el rechazo de enlaces/texto largo; `reporter_id`/`status`/`resolved_by` no se pueden falsificar; la evidencia y el registro no se editan ni se borran; `created_by`/`admin_id` no se falsifican; un usuario normal no puede poner `needs_review` ni `verified`; `google_place_id` único; el borrado de un local arrastra evidencia y avisos pero conserva el registro.

## 6. Reversión
1. Restaura desde la copia del punto 2 *o* ejecuta el `.down.sql` correspondiente (002 antes que 001).
2. `002_…down.sql` **se niega** si hay evidencia, avisos, registro, `google_place_id` o `needs_review`; copia esos datos y, si quieres borrarlos, ejecuta antes `set app.force_down='on';`.
3. Restaura el trigger de la 001 (lo hace el propio down).

## 7. Limitaciones conocidas
- Los cambios hechos a mano en el SQL Editor / Table Editor (rol `postgres`) saltan las RPC y **no quedan anotados**: la API pública ya no puede hacerlos, pero quien tenga acceso al panel de Supabase sí.
- El índice único de `google_place_id` revela a quien propone que ya existe una propuesta con ese identificador (aunque esté pendiente).
- `is_admin()` sigue comparando el email del JWT con uno fijo (heredado; ver `docs/architecture-security.md` §4). No lo he cambiado.
- Los límites de reportes y propuestas cuentan por cuenta, no por persona real: se pueden esquivar con varias cuentas. Es una mitigación, no una garantía.
- No se guarda contenido de Google salvo el `place_id` (permitido por sus condiciones).
- Los contadores de consumo (`api_usage_daily`) son una estimación interna, no la factura de Google.
