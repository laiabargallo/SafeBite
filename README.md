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

`level`: 1 = opciones sin gluten · 2 = con protocolo · 3 = 100% sin gluten.
