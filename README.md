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
