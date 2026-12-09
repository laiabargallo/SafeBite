# Migraciones de SafeBite (Supabase)

Ninguna migración está aplicada. **Esta rama no ha tocado la base de datos de producción.** Aplícalas tú, en este orden, en *Supabase → SQL Editor*.

| Archivo | Qué hace | Reversión |
|---|---|---|
| `schema.sql` | Esquema base (ya aplicado en producción) | — |
| `migrations/001_classification_model.sql` | Nivel 0, `verified_at`/`verification_note`/`origin`, desmarca «verificados» sin evidencia | `001_…down.sql` (se niega si hay locales de nivel 0) |
| `migrations/002_verification_reports.sql` | `places.google_place_id` (único) y `needs_review`; tablas `app_settings`, `place_evidence`, `place_reports`, `moderation_log`; RLS, restricciones, índices y triggers | `002_…down.sql` (se niega si hay datos; `set app.force_down='on'` para forzar) |

La app funciona con cualquiera de los tres estados: sin 001 ni 002, con 001, con 001+002 (detecta las tablas que faltan y degrada: sin evidencia, sin avisos, periodo de 180 días por defecto).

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

## 5. Pruebas automáticas de permisos (en local, no tocan Supabase)
```bash
bash supabase/tests/run_local.sh
```
Levanta un PostgreSQL desechable, simula `anon`/`authenticated`/`auth.uid()`/`auth.jwt()` y ejecuta: esquema base → 001 → 002 → 002 otra vez (idempotencia) → **~65 comprobaciones de permisos** (anónimo, usuaria, otra usuaria, admin) → down de 002 (debe negarse con datos) → down forzado → down de 001. Salida final: `TODO OK`.
Qué cubre: lectura pública solo de lo aprobado; la cola de avisos y el registro son privados; los límites (5/día, 1 por local y día, 20 abiertos) y el rechazo de enlaces/texto largo; `reporter_id`/`status`/`resolved_by` no se pueden falsificar; la evidencia y el registro no se editan ni se borran; `created_by`/`admin_id` no se falsifican; un usuario normal no puede poner `needs_review` ni `verified`; `google_place_id` único; el borrado de un local arrastra evidencia y avisos pero conserva el registro.

## 6. Reversión
1. Restaura desde la copia del punto 2 *o* ejecuta el `.down.sql` correspondiente (002 antes que 001).
2. `002_…down.sql` **se niega** si hay evidencia, avisos, registro, `google_place_id` o `needs_review`; copia esos datos y, si quieres borrarlos, ejecuta antes `set app.force_down='on';`.
3. Restaura el trigger de la 001 (lo hace el propio down).

## 7. Limitaciones conocidas
- El registro de decisiones lo escribe el panel (acción + anotación, no atómicas). Un cambio hecho a mano en el SQL Editor / Table Editor no queda anotado. Si la anotación falla, el panel avisa.
- El índice único de `google_place_id` revela a quien propone que ya existe una propuesta con ese identificador (aunque esté pendiente).
- `is_admin()` sigue comparando el email del JWT con uno fijo (heredado). No lo he cambiado.
- Los límites de reportes cuentan por cuenta, no por persona real: se pueden esquivar con varias cuentas. Es una mitigación, no una garantía.
- No se guarda contenido de Google salvo el `place_id` (permitido por sus condiciones).
