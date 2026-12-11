# Arquitectura de seguridad, infraestructura y control de costes (fase 3)

Rama `feat/classification-model`. **Nada de esto está desplegado ni aplicado**: ni migraciones en la base real, ni Edge Function en producción, ni publicación en `main`.

## 1. Arquitectura

```
Navegador (GitHub Pages)                         Supabase                                   Google
┌──────────────────────────┐                ┌─────────────────────────────────────┐
│ Mapa:  Maps JS API  ─────┼──── clave pública (solo Maps JS, referente HTTP) ─────────▶ Maps JS
│ Lectura de locales ──────┼──▶ PostgREST (RLS + columnas explícitas, sin user_id)      │
│ Moderación (admin) ──────┼──▶ RPC admin_* (cambio + registro, 1 transacción)          │
│ Google Places ───────────┼──▶ Edge Function google-places ──(clave PRIVADA)──────────▶ Places API (New)
│  · sin clave de Places   │      · lista cerrada de 8 acciones, máscara y SKU fijos     │
│  · foto: URL temporal    │      · origen permitido, límite por actor y global          │
└──────────────────────────┘      · api_consume (atómico) → límites diario/mensual       │
                                  · api_usage_daily: solo contadores, sin PII            │
                                  └─────────────────────────────────────┘
```
- **Compatibilidad con las condiciones de Google (lo que he comprobado y lo que no).** La función no guarda ni cachea contenido de Places (`Cache-Control: no-store`, sin tablas con contenido; solo contadores). Los datos se muestran al usuario con la atribución que ya existía; el `place_id` es lo único que se guarda. Las páginas de políticas que leí no prohíben expresamente un intermediario de servidor, pero **no soy quien acepta los Términos**: quien los acepte (sobre todo con facturación en el EEE) debe confirmarlo. Pendiente de revisar: el logotipo de Google cuando los resultados se listan sin mapa de Google (ya hay un icono «G» y un aviso; no he cambiado la identidad visual).
- **Coste de usar Edge Functions.** Añade una invocación por petición a Google y su propio límite de plan en Supabase. **No pude consultar los precios/límites actuales de Supabase** (la red de la sesión no los permitía): verifícalos.
- **Qué NO lo sustituye**: las cuotas de Google Cloud (el freno real ante un fallo del servidor) y la rotación de la clave histórica (`docs/google-cloud-setup.md`).

## 2. La Edge Function (`supabase/functions/google-places/`)
- `handler.ts` (puro, probado) y `index.ts` (cableado Deno, **no probado en Deno real**: solo revisado).
- **No es un proxy abierto**: acciones `discover`, `match`, `name`, `autocomplete`, `place`, `photo_ref`, `info`, `photo`. Cada una tiene URL, método, máscara de campos y SKU **fijos en el servidor**; el cliente solo aporta valores validados (latitud/longitud, radio 1–50 km, idioma ∈ es/ca/en/fr, `place_id` por expresión regular, texto ≤ 80 caracteres sin caracteres de control ni `<>`, índice de consulta de una lista fija, nombre de foto con regex y ancho 100–800). Campos extra se ignoran; cuerpo ≤ 4 KB.
- **Clave privada**: solo en `Deno.env`; viaja únicamente en la cabecera hacia Google. Los errores de Google **no se reenvían** (solo una categoría: `upstream_denied/quota/rejected/error`), y los registros solo contienen `{ev, op, sku, status}`: **sin clave, IP, texto de búsqueda ni coordenadas** (hay pruebas).
- **Límites**: por actor y minuto/día y global por minuto (`api_rate_hit`). El actor lo calcula el **servidor**: SHA-256 de `sal | día | IP` (`cf-connecting-ip` o la última entrada de `x-forwarded-for`), 12 bytes; **no se confía en ningún identificador enviado por el cliente** (hay pruebas con cabeceras y campos falsos). Después `api_consume(op, sku)` reserva cupo de forma atómica contra los límites diario y mensual (`api_limits`, editables por la admin). Si se agotan: 503 `budget_daily|budget_monthly|disabled` sin llamar a Google; el cliente pausa 10 min y la web sigue funcionando.
- **Errores y caída de Google**: tiempo máximo de 8 s; 429 de Google → `upstream_quota`; el cliente muestra un mensaje traducido (es/ca/en/fr) y **no se rompe nada más** (la lista de OpenStreetMap, los locales de SafeBite y el mapa siguen). Los errores cuentan en `api_usage_daily.errors`.
- **Cliente** (`src/google.ts`): no conoce la clave de Places; deduplica peticiones en vuelo; pausa tras `rate_limited`/`budget_*`; aproxima la posición enviada (2–3 decimales); cachés **solo en memoria** con caducidad.

## 3. Migración 003 (independiente: `supabase/migrations/003_security_costs.sql` + `.down.sql`)
1. **Privacidad**: `places.user_id` y `place_evidence.created_by` ya no son legibles por `anon` ni `authenticated` (permiso por columna); el cliente usa listas de columnas explícitas (hay una prueba que impide `select *` e identificadores en las lecturas). `reporter_id`, `resolved_by` y `admin_id` tampoco se piden desde la web.
2. **Moderación atómica**: `admin_moderate_place`, `admin_record_evidence`, `admin_resolve_report`, `admin_save_settings`, `admin_set_limits` hacen el cambio **y** su anotación en `moderation_log` en una sola transacción, con fila bloqueada (`FOR UPDATE`). Se retiran los permisos directos de `UPDATE/DELETE` sobre `places`, `INSERT` sobre `place_evidence` y `moderation_log`, `UPDATE` sobre `place_reports`/`app_settings`: **ya no hay forma de cambiar un nivel, una verificación o una decisión sin que quede registrada** (probado con `authenticated`, incluida la admin). Si algo falla, no se guarda ni el cambio ni la anotación.
3. **Evidencia suficiente**: `evidence_problems()` (misma regla que `assessEvidence` en TypeScript) bloquea «verificar» con evidencia insuficiente o incoherente; guardar parcial siempre se puede.
4. **Antispam sin carreras**: bloqueo consultivo por persona al crear reportes y locales; límites 5 reportes/día, 1 por local y día, 20 abiertos, 10 propuestas/día y 20 pendientes. Siguen siendo por cuenta (varias cuentas los esquivan: mitigación, no garantía).
5. **Consumo**: `api_limits`, `api_usage_daily`, `api_rate_buckets` (RLS activada, sin acceso para `anon`/`authenticated`); `api_consume`, `api_record_error`, `api_rate_hit` ejecutables **solo por `service_role`**; lectura/edición para la admin vía RPC con `is_admin()`.
6. **Permisos de funciones**: `REVOKE ... FROM PUBLIC` en todas las funciones nuevas (PostgreSQL concede `EXECUTE` a `PUBLIC` por defecto) y concesión explícita a quien corresponde; todas las `SECURITY DEFINER` fijan `search_path`.

**Carreras en los límites**: `api_consume` toma un bloqueo consultivo por operación dentro de la transacción; la prueba `run_local.sh` lanza **30 clientes en paralelo con un límite de 5 y exige exactamente 5 reservas**. `api_rate_hit` es un `INSERT … ON CONFLICT DO UPDATE` atómico.

## 4. Revisión de la seguridad de Supabase (001, 002 y 003)
| Punto | Estado |
|---|---|
| RLS activa en todas las tablas | Sí; `places`, `place_evidence`, `place_reports`, `moderation_log`, `app_settings`, y las tres de consumo. |
| `anon` | Lee solo locales aprobados, su evidencia y los ajustes; no escribe nada. |
| Usuario normal | Propone locales (forzados a `origin='community'`, `needs_review=false`, `verified=false`), informa de problemas y no lee nada privado; no puede modificar verificaciones, niveles, evidencia ni decisiones. |
| Administradora | Todo por RPC con registro; `is_admin()` se comprueba **dentro** de cada RPC (no solo por RLS). |
| Identificadores de colaboradores | No legibles por ninguna API pública. |
| Registro de moderación | Solo añadir; sin edición ni borrado; `admin_id` lo pone la base. |
| **Riesgo heredado no cambiado**: `is_admin()` compara el **correo del JWT** con uno fijo | Es seguro mientras Supabase exija confirmar el correo (enlace mágico / Google). Si algún día se activa un registro sin confirmación, alguien podría registrar ese correo. Recomendación: mantener «Confirm email» activo y valorar una tabla `admins(user_id)` en vez de un correo fijo. No lo he cambiado (afecta a quien administra hoy). |
| Funciones `SECURITY DEFINER` | `search_path` fijado; permisos de ejecución mínimos. Los *triggers* no son invocables por RPC. |
| `service_role` | Solo en la Edge Function (variable inyectada por Supabase). Nunca en la web. |

## 5. Diferencias entre la base de pruebas y Supabase real
Las pruebas (`npm run test:db`, también en CI) usan un **PostgreSQL 16 desechable** con un stub mínimo. No sustituyen a una prueba en un proyecto Supabase de pruebas:
- Los roles `anon`, `authenticated` y `service_role` son creados por el stub sin los **privilegios por defecto** que Supabase concede en el esquema `public` (en Supabase, las tablas y funciones nuevas nacen con permisos amplios para esos roles). Por eso las migraciones **revocan y conceden explícitamente** todo; aun así, **comprueba los permisos reales** tras aplicarlas (consulta en `MIGRATIONS.md`).
- `auth.uid()`/`auth.jwt()` están simuladas con `request.jwt.claims`; no pasan por PostgREST ni por GoTrue (no se prueban cabeceras, expiración ni verificación de firma).
- No se prueba PostgREST (`.rpc()`, `select=` con *embedding*, códigos `PGRST…`), Realtime, el almacenamiento ni las extensiones de Supabase.
- `pg_cron`, copias de seguridad, replicación y los límites de conexión de Supabase no existen aquí.
- La Edge Function se prueba con un `fetch` y un acceso a base de datos **simulados** (Vitest en Node); **no se ha ejecutado en el runtime de Deno de Supabase** ni contra Google real.

## 6. Qué no se ha podido comprobar (y se ha simulado)
- Llamadas reales a Google (precio real, cuotas, forma exacta de `photoUri`, comportamiento con claves restringidas): **simuladas**; los precios son los de la documentación oficial.
- Despliegue de la función, secretos, CORS real desde el navegador y cabeceras de IP reales de Supabase/Cloudflare.
- Facturación real y la región de tu cuenta.
- Rendimiento bajo carga real (solo se probó la concurrencia de la reserva de cupo en PostgreSQL).

## 7. Riesgos y posibles regresiones
- **Las funciones de Google quedan apagadas** hasta definir `VITE_PLACES_PROXY_URL` (y el mapa de Google, hasta definir `VITE_GOOGLE_MAPS_KEY`). La web publicada hoy dejaría de mostrar Google si se desplegara esta rama sin configurar ambas.
- Las valoraciones ya no aparecen en la búsqueda por nombre ni al elegir una sugerencia (se evita el SKU Enterprise); sí siguen en los candidatos por reseñas y en el botón «Qué dice Google».
- El descubrimiento inicial muestra hasta 20 sitios; el resto exige «Buscar más». Es el compromiso coste/cobertura.
- Un atacante que falsifique el origen y rote IPs puede gastar hasta los límites internos (diario/mensual) y las cuotas de Google. Por eso hay tres capas (límite por actor, límite global, cuota de Google).
- `api_rate_buckets` guarda un hash seudónimo del actor hasta 24 h (se borra al siguiente uso del limitador); está en la política de privacidad.
- Admin: un panel que antes escribía directamente ahora depende de la migración 003 (sin ella muestra el aviso «Falta aplicar la migración 003» y no puede moderar). Se aplican **juntas la 003 y el cliente**.
