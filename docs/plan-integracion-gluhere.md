# Plan de integración del rediseño GluHere (concepto D «Mezcla»)

> Estado: **plan, sin código**. Aprobado por la usuaria: concepto D, y **la app pasa a llamarse GluHere ya**. Se implementará en una rama nueva `feat/gluhere-redesign` (desde `feat/classification-model`). **No se toca `main`, no se publica, no se ejecutan migraciones.** Antes de cada fase se enseñan capturas y se espera el visto bueno.

## 1. Qué hay hoy en la app real (inventario)
- **Una sola pantalla** (`src/App.tsx`, 808 líneas): barra superior (marca, buscador, idioma, login) · barra de filtros · `main` con lista a la izquierda (430 px) y mapa a la derecha; en móvil alterna lista/mapa (`.view-toggle`).
- **No existe ficha de detalle**: cada tarjeta se despliega (`card-more`) con etiquetas, evidencia, `GoogleBox` y `VerificationBox`.
- **Mapa**: Google Maps JS (`GMap.tsx`, `google.maps.Marker`, InfoWindow, fotos de Google vía `resolvePhoto`) y **Leaflet/OSM como alternativa** si falla.
- Diálogos nativos `<dialog>`: exportar, login (magic link + Google), proponer, reportar. Panel admin (`Admin.tsx`, `src/admin/*`).
- Estilos: un solo `src/index.css` (297 líneas, paleta crema/naranja, Bricolage + Inter + Caveat).
- Tests: vitest para clasificación, verificación, Google, matching, cloud, admin, costes. **No se modifican.**

## 2. Qué se conserva y qué se cambia
| Se conserva (sin tocar) | Se rehace (solo capa visual) |
|---|---|
| `classification.ts`, `verification.ts`, `matching.ts`, `google.ts`, `cloud.ts`, `reports.ts`, `types.ts`, `costs.ts`, `osm.ts`, `staticData.ts`, `supabase/`, workflows | `index.css`, `index.html`, `Icons.tsx`, el JSX de `App.tsx`, `GMap.tsx` (solo estilo del mapa y pines), `GoogleBox.tsx` / `VerificationBox.tsx` (presentación), diálogos, `i18n.ts` (solo textos de marca) |

La lógica de estados (`items`, filtros, `selId`, `view`, `user`, etc.) se mantiene; se extrae el JSX en componentes pequeños (`MapScreen`, `Rail`, `PlaceCard`, `Feed`, `PlaceSheet`, `FiltersSheet`, `Dock`) para no engordar `App.tsx`.

## 3. Del prototipo a la app: equivalencias
| Prototipo (D) | App real |
|---|---|
| Inicio = mapa a pantalla completa | `section.map` ocupa todo; la lista pasa a ser vista «Lista» (feed) |
| Pin píldora con distancia + ✓ | `google.maps.Marker` con icono SVG propio (ya se usa `data:image/svg+xml`) con el color del bloque y ✓ si verificado. Leaflet: `CircleMarker` → `divIcon` equivalente |
| Carrusel inferior sincronizado | Nuevo componente `Rail` con `scroll-snap`, ligado a `selId` |
| Vista «Lista» = feed de bloques de color con foto en arco | Nuevo `Feed`; la foto sale de Google (`photos` ya cargadas) |
| Ficha (hero + banda Estado/Nivel/Distancia + secciones) | **Pantalla nueva** `PlaceSheet` que sustituye al despliegue `card-more`; reutiliza `VerificationBox`/`GoogleBox` y sus datos |
| Dock 4 destinos | Explorar · Proponer · Perfil (login/admin). **Favoritos no existe** (ver §5) |
| Filtros en hoja | `FiltersSheet` con los mismos filtros (`minLevel`, `trustFilter`, `googleFilter`) |
| Estados carga/vacío/error | Ya existen en la lógica (`loading`, `status`, `discErr`); solo se restilizan |
| 4 idiomas | `i18n.ts` ya los tiene; se añaden pocas claves nuevas (ca/es/en/fr) |

## 4. Nombre: SafeBite → GluHere (decidido: ya)
**Sí cambia:** `index.html` (title, theme-color), `favicon.svg` (sello GluHere), `README.md`, `public/privacidad.html` (textos y título; revisar que el responsable/contacto no cambie), las ~56 cadenas de `src/i18n.ts` + `verification.ts` (6), `classification.ts` (2), `types.ts` (3), `cloud.ts` (2), `admin/labels.ts` (1) — **solo textos visibles**, no identificadores ni claves.
**No cambia (decisión a confirmar):** nombre del repositorio y URL de GitHub Pages (`/SafeBite/`), `name` en `package.json`, tablas/funciones/migraciones de Supabase, claves de `localStorage`, ya que renombrarlos rompe enlaces y datos guardados. Se documentará como «nombre interno heredado». Cambiar repo/URL sería un paso aparte, tuyo.
**Aviso:** SQL de migraciones ya aplicadas **no se edita**.
**Pendiente tuyo:** comprobar que «GluHere» está libre como marca/dominio antes de publicar.

## 5. Decisiones por defecto (dime si quieres otra)
- **Fotos**: en la app real **no se usan** las fotos de Pexels. Se muestran las fotos de Google ya obtenidas por `resolvePhoto` (con la atribución que exige Google) y, si no hay, estado «Sin foto» elegante. Nunca se muestran fotos ilustrativas como si fueran del local.
- **Favoritos, registro, onboarding, perfil con ajustes**: **fuera de la primera versión** (no existen en SafeBite). Se rediseña lo que hay (login, proponer, reportar, admin, exportar). Quedan como fase posterior con su propio plan, sobre todo favoritos (requieren tabla y migración, que tú tendrías que aprobar).
- **Mapa**: se mantiene Google Maps como principal (y Leaflet como alternativa), con un estilo claro y neutro acorde a la paleta (`styles` ya soportado). Sin «mapa simulado».
- **Tipografía**: Bricolage Grotesque (ya instalada) + DM Sans (`@fontsource-variable/dm-sans`, OFL, una dependencia nueva a aprobar). Se eliminan Inter y Caveat si nada más los usa.
- **Sin dependencias nuevas** salvo DM Sans. Sin librería de componentes.

## 6. Fases (cada una con commit, pruebas y capturas antes de seguir)
1. **Base**: tokens (colores, tipografía, radios, movimiento), `Icons`, sello/favicon, `index.html`; nombre GluHere en textos. *Verifica:* `npm test`, `npm run build`, `npm run lint`, contraste AA.
2. **Mapa + carrusel + pines** (móvil y escritorio). *Verifica:* selección pin↔tarjeta, fallback Leaflet, sin peticiones nuevas a Google (mismas llamadas que hoy; los costes no cambian).
3. **Lista/feed + ficha de local** (con evidencias, verificación, reseñas Google como hoy, reportar, cómo llegar).
4. **Filtros, estados y buscador** (+ 4 idiomas).
5. **Diálogos y cuentas**: login, proponer, reportar, exportar; panel admin con el nuevo estilo (sin cambiar su lógica).
6. **Revisión final**: accesibilidad (teclado, foco, `prefers-reduced-motion`), rendimiento, pruebas en móvil real, capturas comparativas, documentación. La publicación (merge a `main`) la decide la usuaria.

## 7. Riesgos
- `GMap.tsx` usa `google.maps.Marker` (deprecado; se mantiene para no cambiar costes/comportamiento). Pasar a `AdvancedMarker` exige `mapId` y se evalúa aparte.
- Atribución de Google en fotos/mapa: no se oculta ni se recorta.
- Tamaño de `App.tsx`: se parte en componentes para poder revisar el diff.
- Textos legales (privacidad) con el nombre nuevo: revisar a mano.

## 8. Qué necesito de ti antes de empezar a programar
1. ¿Vale el §5 (fotos de Google, favoritos/registro fuera de la v1, DM Sans)?
2. ¿Vale dejar repo/URL/Supabase/localStorage con el nombre interno SafeBite por ahora (§4)?
