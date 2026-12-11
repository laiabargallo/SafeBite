# Aplicar las migraciones de Supabase, paso a paso (GluHere)

> Lo haces tú, en el panel de Supabase. Yo no las ejecuto. Tiempo estimado: 30–45 min.
> Orden obligatorio: **001 → 002 → 003**. Cada archivo se ejecuta entero, uno detrás de otro.
> Marca cada casilla al terminar. **Si algo no cuadra, para y no sigas.**

## Fase A · Preparación (no cambia nada)

- [ ] **A1. Abre el proyecto** en https://supabase.com/dashboard (el que has renombrado a GluHere).
- [ ] **A2. Anota la hora** y cuántos locales hay. En *SQL Editor* → *New query*:
  ```sql
  select count(*) from public.places;
  ```
  Apunta el número: `________`.
- [ ] **A3. Copia de seguridad.** *Table Editor → places → ⋯ → Export to CSV* y guarda el archivo. Si tu plan lo tiene, mira también *Database → Backups* y anota la última copia.
- [ ] **A4. (Recomendado) Proyecto de pruebas.** Crea otro proyecto Supabase gratuito, ejecuta en él `supabase/schema.sql` (cambia `TU_EMAIL` por el tuyo) y haz las fases B–D allí primero. Si no quieres, sigue en producción con la copia del A3.
- [ ] **A5. Mira qué hay ahora.** Ejecuta cada consulta y compara:
  ```sql
  -- a) ¿001 ya aplicada? Esperado ahora: 0 filas (si salen 4, la 001 ya está)
  select column_name from information_schema.columns
   where table_schema='public' and table_name='places'
     and column_name in ('verified_at','verification_note','origin','legacy_verified');

  -- b) ¿hay tablas que chocarían con la 002? Esperado: 0 filas
  select table_name from information_schema.tables where table_schema='public'
   and table_name in ('app_settings','place_evidence','place_reports','moderation_log');

  -- c) la función de administrador
  select prosrc from pg_proc where proname='is_admin';
  ```
  - Si (b) devuelve filas → **para**, avísame.
  - En (c) el texto debe contener **tu correo de administradora**, no `TU_EMAIL`. Si pone `TU_EMAIL`, no tendrás acceso al panel de moderación (se arregla aparte; avísame).

## Fase B · Migración 001 (cambia datos: desmarca «verificados» sin evidencia)

Antes de ejecutar, ten claro: **algunos locales dejarán de salir como verificados** si no tienen evidencia. Es intencionado.

- [ ] **B1.** Abre `supabase/migrations/001_classification_model.sql` en GitHub (rama `main`), copia todo el contenido.
- [ ] **B2.** *SQL Editor → New query*, pega y pulsa **Run**. Debe terminar sin errores (*Success*).
- [ ] **B3. Verifica:**
  ```sql
  select column_name from information_schema.columns
   where table_schema='public' and table_name='places'
     and column_name in ('verified_at','verification_note','origin','legacy_verified');  -- 4 filas
  select count(*) from public.places;   -- igual que en A2
  ```
- [ ] **B4.** Abre https://gluhere.com y comprueba que se ven locales. En la consola del navegador (F12) la petición a `places` ya no debería dar 400 (todavía puede dar 404 la de `app_settings`: es normal hasta la 002).

## Fase C · Migración 002 (tablas nuevas, límites y avisos)

- [ ] **C1.** Copia `supabase/migrations/002_verification_reports.sql`, pégalo en una query nueva y **Run**.
- [ ] **C2. Verifica:**
  ```sql
  select count(*) from public.places;               -- igual que en A2
  select count(*) from public.place_evidence;       -- 0
  select tablename, rowsecurity from pg_tables where schemaname='public'
   and tablename in ('app_settings','place_evidence','place_reports','moderation_log');
  -- las 4 filas con rowsecurity = true
  ```
- [ ] **C3.** En https://gluhere.com: sin sesión, abre la ficha de un local. Con una cuenta normal, «Informar de un problema» funciona y **no** aparece «Moderar». La petición a `app_settings` ya no da 404.

## Fase D · Migración 003 (seguridad y control de costes)

- [ ] **D1.** Copia `supabase/migrations/003_security_costs.sql`, pégalo y **Run**.
- [ ] **D2. Verifica:**
  ```sql
  -- esperado: false, false
  select has_column_privilege('anon','public.places','user_id','select'),
         has_column_privilege('authenticated','public.place_evidence','created_by','select');
  -- esperado: todo false
  select has_table_privilege('authenticated','public.places','update'),
         has_table_privilege('authenticated','public.places','delete'),
         has_table_privilege('authenticated','public.place_evidence','insert'),
         has_table_privilege('authenticated','public.moderation_log','insert');
  -- esperado: true ×3
  select tablename, rowsecurity from pg_tables where schemaname='public'
   and tablename in ('api_limits','api_usage_daily','api_rate_buckets');
  ```
- [ ] **D3.** Con tu cuenta de administradora en gluhere.com: abre *Perfil → Moderar*. El panel carga sin el aviso «Falta aplicar la migración 003». Cambia el nivel de un local de prueba y comprueba que aparece en el *Historial*.
- [ ] **D4.** Con una cuenta normal, el botón «Moderar» no aparece.

## Fase E · Después

- [ ] **E1.** Repite las dos peticiones que fallaban: abre gluhere.com con F12 → *Red* y busca `app_settings` y `places`: deben dar **200**.
- [ ] **E2.** Anota el resultado: `¿todo bien? ____`. Si algo falla, no sigas tocando: copia el mensaje de error exacto (sin claves) y pásamelo.

## Si hay que deshacer

Se hace al revés: **003 → 002 → 001**, con los archivos `*.down.sql` de la misma carpeta (`supabase/migrations/`). Los `down` **se niegan a ejecutarse si ya hay datos** (evidencias, avisos, contadores) para no perderlos. También puedes restaurar la copia del A3.

## Qué NO hacer
- No pegues claves, `DATABASE_URL` ni la `service_role` en chats, issues ni commits.
- No ejecutes `schema.sql` en producción: es solo para un proyecto nuevo de pruebas.
- No saltes de la 001 a la 003: van en orden.

## Cosas que quedan a medias aunque todo salga bien
- La política de privacidad sigue con campos pendientes (`public/privacidad.html`).
- En Supabase → *Authentication → URL Configuration* hay que añadir `https://gluhere.com` (Site URL y Redirect URLs) para que el inicio de sesión funcione.
