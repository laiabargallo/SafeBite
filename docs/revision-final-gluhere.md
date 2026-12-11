# Revisión final del rediseño GluHere (fase 6)

Rama: `feat/gluhere-redesign` (no mergeada a `main`).

## Verificado
- `tsc -b`, `npm run build` y 255 tests (vitest): OK. oxlint: solo avisos de React previos.
- axe-core (WCAG 2 A/AA, 2.1 AA) sobre portada, mapa y ficha, en móvil 390 px y escritorio 1440 px: sin violaciones propias. Queda 1 aviso de la atribución de Leaflet (`link-in-text-block`), que es de la librería y no se puede recortar.
- Contraste: se ha corregido el número de tarjeta (`.k span`) sobre bloques de color.
- Foco visible en campos de diálogos; `prefers-reduced-motion` desactiva animaciones.
- Peso: `dist` 960 KB (fuentes Bricolage Grotesque + DM Sans en woff2 por subconjunto).

## No verificado (requiere dispositivo / claves)
- Pines y estilo del mapa de Google (sin clave ni red a Google en el entorno de desarrollo).
- Teclado y lector de pantalla en móvil real; rendimiento en gama baja.
- Panel admin, proponer y reportar con sesión iniciada (solo heredan colores).
- Fotos de Google con atribución: no hay datos reales en las pruebas.

## Limitaciones conocidas
- Favoritos: solo en el dispositivo (`localStorage` `gluhere:favs`), sobre los locales cargados.
- Nombres internos siguen siendo SafeBite (repo, URL, Supabase, claves `safebite:*`).

## Dominio gluhere (para decidir tú)
Al publicar con un dominio propio hay que: configurar el dominio en GitHub Pages (CNAME + DNS), revisar `base` de Vite y rutas absolutas, actualizar orígenes autorizados de OAuth/Supabase y las restricciones de referrer de la clave de Google Maps, y `public/privacidad.html`. No se ha hecho nada de esto.
