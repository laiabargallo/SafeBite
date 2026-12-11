# Guía de configuración de Google Cloud y Supabase (paso a paso)

Nunca escribas el valor real de una clave en un chat, en un archivo del repositorio ni en un registro. En esta guía todos los valores son marcadores (`<…>`).

## 0. Qué cambió y por qué
Antes había **una sola clave** de Google con el `Places API (New)` activo, escrita en el código del navegador (y una copia por defecto dentro de `src/config.ts`). Cualquiera podía extraerla del código público y gastar con ella dentro de las restricciones de referente (que no son un control fuerte). Ahora son **dos claves** con propósitos separados:

| Clave | Dónde vive | Para qué | APIs permitidas | Restricción |
|---|---|---|---|---|
| **Clave del navegador** (`VITE_GOOGLE_MAPS_KEY`) | En el código público (es pública por diseño) | Cargar el mapa de Google | **Solo** *Maps JavaScript API* | Referente HTTP: `https://<usuario>.github.io/*` (y `http://localhost:*` en desarrollo) |
| **Clave del servidor** (`GOOGLE_PLACES_SERVER_KEY`) | **Solo** como secreto de la Edge Function de Supabase | Llamar a Places API (New) desde el servidor | **Solo** *Places API (New)* | Restricción de API; no admite referente (no es del navegador). Ver el paso 3 sobre IP |

> ⚠️ **La clave que había en `src/config.ts` está en el historial de git (ya es pública).** Hay que **rotarla/eliminarla** (paso 7) aunque el código nuevo ya no la use. Borrar el archivo no la quita del historial.

## 1. Proyecto y facturación
1. Google Cloud Console → crea (o elige) un proyecto exclusivo para SafeBite. No lo mezcles con otros proyectos: Google suma el uso de todos los proyectos de una misma cuenta de facturación para los tramos de precio.
2. *Facturación*: enlaza la cuenta de facturación. Anota **el país/región de la dirección de facturación** (afecta a los Términos; ver `docs/google-costs.md` §6).
3. *APIs y servicios → Biblioteca*: habilita **Maps JavaScript API** y **Places API (New)**. No habilites nada más.

## 2. Clave del navegador (mapa)
1. *APIs y servicios → Credenciales → Crear credenciales → Clave de API*. Nómbrala `safebite-browser-maps`.
2. *Restricciones de la aplicación*: **Sitios web (referentes HTTP)**. Añade solo `https://<tu-usuario>.github.io/*` (y, para desarrollar, `http://localhost:5173/*`).
3. *Restricciones de la API*: **Restringir clave** → solo **Maps JavaScript API**.
4. Guarda el valor en `.env.local` (no se sube al repo) como `VITE_GOOGLE_MAPS_KEY=<clave-del-navegador>` y en los *Secrets/Variables* de GitHub del repositorio si el despliegue lo necesita. (Las variables `VITE_…` acaban dentro del JavaScript público: por eso esta clave **no debe permitir Places**.)

## 3. Clave del servidor (Places)
1. Crea otra clave: `safebite-server-places`.
2. *Restricciones de la API*: **Restringir clave** → solo **Places API (New)**.
3. *Restricciones de la aplicación*: las Edge Functions de Supabase **no tienen IP de salida fija y documentada que puedas permitir**, así que normalmente se deja *Ninguna* y se protege con: restricción de API + cuotas (paso 4) + los límites internos de SafeBite + rotación (paso 7). **No he podido comprobar** si tu plan de Supabase ofrece IP fija; si la ofrece, restringe por IP.
4. **No** la pegues en ningún archivo del repo. Se guarda como secreto (paso 6).

## 4. Cuotas (esto sí frena el gasto)
*APIs y servicios → Places API (New) → Cuotas y límites del sistema.* Para cada método que usa SafeBite (**Text Search**, **Place Details**, **Place Photos**, **Autocomplete**) baja la cuota «por día» a un valor que puedas pagar. Ejemplo orientativo de partida (ajústalo con `docs/google-costs.md`): Text Search 300/día, Details 300/día, Photos 1.500/día, Autocomplete 1.500/día.
- Una **cuota** de Google devuelve error al llegar al límite: **es el freno real**. Mantenla **por encima** de los límites internos de SafeBite (para que sea SafeBite quien frene primero con un mensaje claro) pero **por debajo** de lo que estés dispuesto a pagar en el peor caso.
- La cuota es independiente por método; no hay un tope global de dinero.

## 5. Presupuestos y alertas (avisan, **no detienen**)
*Facturación → Presupuestos y alertas → Crear presupuesto*: define un importe mensual y umbrales (50 %, 90 %, 100 %) con aviso por correo.
> **Una alerta de presupuesto no detiene la facturación ni apaga las APIs.** Solo notifica (con retraso: el coste se contabiliza con demora). Si quieres un corte automático hay que construirlo aparte (p. ej. una función que deshabilite la API o desvincule la facturación al recibir la alerta); **no está implementado** y desvincular la facturación apaga todo el proyecto. Por eso el freno real son las cuotas y los límites internos.

## 6. Secretos y Edge Function en Supabase (sin desplegar nada todavía)
Requisitos: CLI de Supabase y un **proyecto de pruebas** (no el de producción) para la primera vez.

```bash
# 1) Enlaza el proyecto de PRUEBAS
supabase link --project-ref <ref-del-proyecto-de-pruebas>

# 2) Secretos (el valor se escribe en tu terminal; no lo pegues en chats ni en archivos del repo)
supabase secrets set GOOGLE_PLACES_SERVER_KEY="<clave-del-servidor>"
supabase secrets set RATE_SALT="$(openssl rand -hex 32)"
supabase secrets set ALLOWED_ORIGINS="https://<tu-usuario>.github.io,http://localhost:5173"
# Opcionales (valores por defecto: 20/min, 400/día por actor, 300/min global)
supabase secrets set RATE_PER_MINUTE=20 RATE_PER_DAY=400 RATE_GLOBAL_PER_MINUTE=300

# 3) Aplica la migración 003 en el proyecto de pruebas (ver supabase/MIGRATIONS.md) y despliega la función
supabase functions deploy google-places --no-verify-jwt
```
- `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase en la función: no los configures tú. **La clave `service_role` nunca va al navegador ni al repo.**
- `--no-verify-jwt` (o `verify_jwt = false`, ver `supabase/config.toml.example`): las claves *publishable* nuevas no son JWT legados. La función aplica su propio control: **origen permitido (`ALLOWED_ORIGINS`) + límite de ritmo por actor + límites globales**. Importante: el origen lo envía el cliente y **un script puede falsificarlo**; lo que realmente protege el gasto son el límite por actor (hash de IP con sal diaria), el límite global por minuto y los límites diario/mensual atómicos. Si tu uso crece, el siguiente paso es exigir sesión o un desafío anti-bots (p. ej. Cloudflare Turnstile) en las operaciones caras.
- En la web: `VITE_PLACES_PROXY_URL=https://<ref>.supabase.co/functions/v1/google-places` (solo cuando la función esté desplegada; sin ella las funciones de Google quedan apagadas y el resto de la app funciona igual).
- Variables locales: copia `.env.example` a `.env.local` y rellénalo; `.env.local` está en `.gitignore`.

## 7. Rotación de claves
- **Ahora (obligatorio)**: la clave histórica del repositorio debe darse por comprometida. Crea las dos claves nuevas, configura la web y el secreto, y **elimina la antigua** (Credenciales → la clave → *Eliminar*), no basta con restringirla.
- **Periódica / si hay sospecha**: crea una clave nueva → `supabase secrets set GOOGLE_PLACES_SERVER_KEY=…` → vuelve a desplegar la función para asegurar que todas las instancias cargan el valor nuevo (`supabase functions deploy google-places --no-verify-jwt`) → comprueba → elimina la vieja.
- Si ves consumo anómalo: baja las cuotas a 0 o desactiva la operación en *Administración → Consumo y costes* (efecto inmediato), y rota la clave.
- Auditoría: *Cloud Console → APIs y servicios → Métricas* muestra uso por clave y por método; compáralo con el panel de SafeBite.

## 8. Comprobaciones tras configurar
1. `curl` a la función **desde un origen no permitido** → 403.
2. Desde la web (origen permitido): una búsqueda funciona y, en las herramientas del navegador (pestaña Red), **ninguna petición lleva una clave de Places** ni va a `places.googleapis.com`.
3. `grep -r "AIza" dist/` sobre el build **no debe encontrar la clave del servidor** (la del navegador sí aparecerá: es pública).
4. En el panel «Consumo y costes» aparecen los contadores y, al bajar un límite a 1, la 2.ª petición devuelve el aviso de límite.
