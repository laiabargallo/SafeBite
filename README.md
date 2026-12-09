# SafeBite — Restaurantes sin gluten

Web app móvil para encontrar restaurantes sin gluten cerca de ti, en cualquier país.
Los datos salen de OpenStreetMap (`diet:gluten_free`) y se muestran como no verificados
hasta que la comunidad celíaca los confirme.

```bash
npm install
npm run dev
```

## Locales propios (`public/locales.json`)

Aquí se añaden los locales que SafeBite ha **comprobado uno a uno** mirando la web, la carta
o las redes del propio local. No se copian listas de otras webs o apps.

```json
[
  {
    "name": "Nombre del local",
    "city": "Barcelona",
    "address": "Calle y número",
    "lat": 41.3874,
    "lng": 2.1686,
    "cuisine": "Pizzería",
    "level": 3,
    "notes": "Qué consta y dónde (p. ej. «la carta indica obrador 100% sin gluten»)",
    "sourceUrl": "https://enlace-a-la-prueba"
  }
]
```

`level`: 0 = sin información suficiente · 1 = opciones sin gluten declaradas · 2 = protocolo declarado · 3 = 100% sin gluten declarado.

Un local solo se muestra como **verificado por SafeBite** si la entrada incluye una evidencia real de la comprobación:

```json
"verification": { "at": "2026-03-01", "note": "Carta oficial revisada y llamada al local" }
```

Sin `verification` (fecha y nota) el local sale como información aportada, no como verificada.

## Clasificación (nivel declarado ≠ fiabilidad)

Ver `src/classification.ts` (código puro, con pruebas en `src/classification.test.ts`; `npm test`).
Google (reseñas, nombre o aparecer en resultados) nunca asigna nivel ni verificación.
La migración opcional de la base de datos está en `supabase/migrations/` (con su `.down.sql`).

## Fiabilidad, verificación y moderación

- **Coincidencias** (`src/matching.ts`): el `place_id` de Google manda; sin él se combinan nombre, dirección y distancia. La cercanía sola nunca fusiona y, ante la duda, los locales quedan separados (con un aviso «posible duplicado»).
- **Evidencia** (`src/verification.ts`): cada comprobación guarda origen (declarado por el local / comprobado por SafeBite), fecha, fuente, web o documento y 7 características Sí/No/Sin datos. Solo una comprobación de SafeBite verifica; caduca a los 180 días (configurable en `app_settings`) y el historial se conserva. Una mención de Google nunca modifica ni revoca una verificación.
- **Avisos** (`src/reports.ts`): usuarios con cuenta, cola privada, 5/día y 1 por local y día (también en SQL).
- **Panel** (`src/Admin.tsx`, `src/admin/`): propuestas, evidencia (guardar parcial / verificar), incidencias, caducidades, historial de decisiones (con motivo), duplicados y **consumo y costes**. Las decisiones pasan por RPC atómicas (cambio + registro en una transacción).
- **Base de datos**: `supabase/MIGRATIONS.md` (copia de seguridad, orden, comprobaciones, reversión). Pruebas de permisos en local: `npm run test:db`.

## Google: claves, proxy y costes (fase 3)
- **Dos claves distintas.** La del navegador (`VITE_GOOGLE_MAPS_KEY`) solo sirve para el mapa (Maps JavaScript API, con restricción por referente). La de Places es **privada** y vive solo como secreto de la Edge Function `google-places` (`supabase/functions/google-places/`); la web nunca la conoce. Sin `VITE_PLACES_PROXY_URL` las funciones de Google quedan apagadas y el resto de la app funciona igual.
- **Proxy cerrado y con límites**: ocho acciones con máscara y SKU fijos, validación estricta, límite por actor (hash con sal diaria, sin guardar la IP) y global, y límites internos diario/mensual atómicos que se editan en *Moderación → Consumo y costes*.
- **Menos peticiones**: descubrimiento progresivo (1 petición por defecto + «Buscar más»), caché en memoria por zona, miniaturas solo cuando se ven y con tope (`VITE_PHOTO_LIMIT`), máscaras mínimas, sesiones de Autocomplete.
- Documentos: [`docs/google-costs.md`](docs/google-costs.md) (estudio con fuentes oficiales y escenarios), [`docs/google-cloud-setup.md`](docs/google-cloud-setup.md) (guía paso a paso), [`docs/architecture-security.md`](docs/architecture-security.md) (arquitectura, revisión de seguridad, límites de lo comprobado). Variables de ejemplo: `.env.example`.
- La política de privacidad (`public/privacidad.html`) es un **borrador** con los campos legales marcados `[PENDIENTE]`.
