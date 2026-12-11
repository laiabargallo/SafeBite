# SafeBite en el EEA: diseño con Google Maps + Places UI Kit

> **CORRECCIÓN (2026-12-09, ver `docs/prototipo-ui-kit-resultados.md` §4 y `node scripts/profit.mjs`):** las tablas de rentabilidad de este documento **omitían el IVA (21 %)** del precio al consumidor, usaban una sola comisión (15 %) y un premium «típico» sin considerar el que agota su tope. Corregido, el ingreso neto por suscriptor baja un 21 % y la conversión de equilibrio sube: p. ej. Places API a 10.000 usuarios y 4,99 € pasa de **7,4 % a 9,8 %** (12,8–13,3 % con comisión 30 %). Para el EEA este modelo **no es aplicable** (ver `docs/places-ui-kit-eea.md`). Usa las cifras corregidas.

> Estado: **estudio y propuesta de diseño. No se ha cambiado código ni arquitectura, no se ha publicado nada y no se ha generado consumo real en Google.**
> Complementa `docs/viabilidad-economica.md` (§8 EEA), que queda **superado en lo relativo al EEA** por este documento.
> Datos confirmados por el responsable (2026-12-09): proyecto de Google Cloud **creado hoy**, cuenta **personal**, facturación en **España** → aplican las **EEA Terms of Service** y las **EEA Service Specific Terms** desde el primer día; no existe «estado sin modificar».
> Requisito indispensable: **Google Maps sigue siendo el mapa principal** y las reseñas con «gluten» siguen siendo el motor de descubrimiento.
> Fuentes oficiales consultadas el 2026-12-09 (todas en `developers.google.com` / `cloud.google.com`): FAQ EEA, EEA Terms, EEA Service Specific Terms (§15–16), *Places API Permitted Uses* (4-jun-2025), páginas *Places UI Kit* (overview, get-started, place-search, advanced-place-search, advanced-place-details, advanced-place-list), notas de versión de Maps JavaScript API, lista de precios («Last updated 2026-11-19»).

## 1. Qué dicen exactamente las reglas (hechos)

1. **Places API (New y Legacy), EEA:** salvo `latitude`, `longitude` y `place_id`, el contenido **no puede usarse «con cualquier mapa»** (mostrarlo sobre, junto o asociado visualmente a un mapa —Google incluido— o enlazarlo) y solo puede usarse para los *Permitted Uses*: autocompletado/direcciones, tiendas propias, CRM, notas ligadas a lugares, contexto inmobiliario, transacciones, juegos, etiquetar lugares en redes sociales, domótica. **Descubrir restaurantes no está.**
2. **Excepción expresa (SST §15.3 y §16):** esas restricciones **no se aplican al Places UI Kit**, que *«funciona con cualquier mapa, incluidos los de terceros»* y es la vía que Google ofrece en el EEA para mostrar contenido de lugares junto a un mapa.
3. **Cacheo permitido:** `place_id` (indefinido) y lat/lng (≤ 30 días) también para Places API y UI Kit. **Todo lo demás, no.**
4. **Estado del UI Kit:** la página *overview* aún lleva un aviso «Experimental (pre-GA)», pero las notas de versión de Maps JavaScript API (**3.66.11a, 22-oct-2026**) dicen: *«Places UI Kit Pro elements (AdvancedPlaceDetailsElement, AdvancedPlaceDetailsCompactElement, AdvancedPlaceSearchElement, AdvancedPlaceListElement) are now generally available in the weekly channel.»* → **usar `v: "weekly"`**, no `beta`. El aviso de la página parece obsoleto (confirmar en la consola).
5. **Atribución y no alteración (SST §16.1):** no se pueden quitar, alterar ni ocultar atribuciones, enlaces ni avisos que Google incluye en los elementos. Debe quedar claro qué es contenido de Google y qué no es de Google (ToS EEA): en SafeBite, **marcar visualmente lo verificado por SafeBite frente a lo que muestra Google**.
6. **Precios (lista oficial global, USD/1.000):** *Places UI Kit Query* (elementos Essentials: Place Search, Place Details…) 1,00 (10.000 gratis/mes); **Places UI Kit Pro** (elementos Advanced) 5,00 (5.000 gratis/mes); tramos de volumen ≤100k, ≤500k, ≤1M, ≤5M, >5M: 5 / 4 / 3 / 1,5 / 0,38; *UI Kit – Autocomplete Per Session* 10,00 (10.000 gratis). **Se factura por instanciación del componente, no por los datos que devuelve**: *«a Places UI Kit Nearby Search won't create any additional charges for returning photos of each place»*. Fotos y reseñas van incluidas.

## 2. Qué ofrece el UI Kit para el caso de uso de SafeBite

| Necesidad | Elemento / mecanismo (oficial) | Nivel | Notas |
|---|---|---|---|
| Buscar restaurantes en una zona por texto («gluten free») | `<gmp-advanced-place-search>` + `<gmp-place-text-search-request text-query="…" location-bias/restriction max-result-count>`; también `…-nearby-search-request` (tipos, `rankPreference`) | **Pro** | Filtros de la petición: precio, valoración mínima, abierto ahora, ranking por distancia/popularidad. Google ordena por relevancia de texto como en Maps (comportamiento **no verificado** en UI Kit, debe probarse). |
| **Búsqueda de texto dentro de las reseñas** | `<gmp-place-reviews query="gluten" rank-preference="newest">` y `<gmp-place-media query="gluten">`: **solo muestran reseñas y fotos que mencionan el término** | **Pro** (los atributos de configuración de fotos/reseñas son solo Pro) | Está documentado en Search, Details y List. |
| Saber cuántas reseñas/fotos mencionan «gluten» | Propiedades `searchReviewsCount` y `searchMediaCount` (tras el evento `gmp-load`) | Pro | **Es un número legible por código.** Permite ordenar/destacar en la sesión sin leer el texto. |
| Lista de **nuestros** locales verificados con datos de Google | `<gmp-advanced-place-list places="places/ID1 places/ID2 …">` | Pro | Admite `<gmp-place-media query=…>`, botones, atribución, `gmp-error`. Usa los **place_id guardados en SafeBite** (permitido). |
| Ficha completa | `<gmp-advanced-place-details>` / `-compact` con `gmp-place-reviews`, `gmp-place-review-summary` (resumen IA), `gmp-place-media`, `gmp-place-rating`, `gmp-place-attribution` | Pro | Resumen IA de reseñas incluido como elemento. |
| Pines en el mapa de Google | `placeSearch.places` (objetos `Place` con `id` y `location`) tras `gmp-load`; el ejemplo oficial crea `AdvancedMarkerElement`s, ajusta `fitBounds` y abre un `InfoWindow` con el detalle | — | Es el patrón oficial **Google Maps + lista UI Kit**. |
| Selección y errores | eventos `gmp-select` (devuelve `place`) y `gmp-error` | — | `gmp-select` permite sincronizar lista ↔ mapa ↔ nuestra ficha. |
| Acciones | `<gmp-place-link action="open-website|open-directions|open-map|call">` | — | Mantiene «Ver en Google Maps». |
| Autocompletar | `BasicPlaceAutocompleteElement` (devuelve `place_id`) o Autocomplete (New) en proxy (uso permitido nº 1) | UI Kit Autocomplete 10/1.000 por sesión; API 2,83/1.000 por petición | Ambos permitidos. |
| Mapa | Maps JavaScript API (Dynamic Maps, 7/1.000) | — | Sin cambios; Google Maps sigue siendo el mapa principal. |

## 3. Propuesta de diseño «SafeBite-EEA»

**Idea:** Google dibuja el contenido de Google (reseñas, fotos, resumen, valoración); **SafeBite aporta la inteligencia** que sí es suya: verificación, evidencias, niveles de riesgo, avisos, comunidad, y los `place_id` y coordenadas permitidos.

Flujos (sin código; para una fase posterior):

1. **Descubrir en una zona.** El usuario busca («cerca», ciudad o nombre). Se instancia **un** `gmp-advanced-place-search` con `text-query` «gluten free» (y variantes por idioma) restringido a la zona visible; dentro de cada ítem, `gmp-place-media query="gluten"` y `gmp-place-reviews query="gluten"`. Con `gmp-load` se leen `places` → pines en el mapa de Google y, si se desea, se guardan `place_id` + lat/lng (≤30 días).
2. **Fusionar con lo verificado.** Los `place_id` recibidos se cruzan con la base propia: los verificados se marcan con el sello SafeBite (contenido **no de Google**, claramente diferenciado). Los verificados que Google no devuelva se muestran con `gmp-advanced-place-list` usando sus `place_id` guardados.
3. **Ranking y destacados sin leer el texto.** Con `searchReviewsCount`/`searchMediaCount` (propiedades del elemento, en sesión, no persistidas) se puede indicar «N reseñas mencionan gluten». **Pendiente de prueba:** si se obtiene por cada ítem de un Search sin instanciar un Details por local, y cuánto cuesta (ver §6).
4. **Ficha.** Al seleccionar (`gmp-select`) se abre `gmp-advanced-place-details` (con `query="gluten"`, resumen IA y atribución) junto a la ficha SafeBite (verificación, evidencias, avisos).
5. **Autocompletar y nombre.** Autocompletar → `place_id` → buscar en SafeBite; si el local no está, `gmp-advanced-place-details`, con botón de «proponer a SafeBite» (el `place_id` sí puede guardarse).

**Qué pasa con lo existente:**

| Hoy (Places API vía proxy) | En EEA | Cambio |
|---|---|---|
| Descubrimiento con reseñas, análisis propio del texto (`analyzeReview`) | **No permitido** mostrar ese contenido junto al mapa; no se debe procesar texto de Google para producir contenido visible | Sustituir por UI Kit con `query`; el «análisis de gluten» pasa a ser el **filtro de Google** + `searchReviewsCount`. El análisis propio queda para **evidencias de SafeBite** (texto escrito por la comunidad/administración), no para reseñas de Google. |
| Fotos vía `photo_ref` | No permitido junto al mapa | `gmp-place-media` (incluido en el precio). |
| «Qué dice Google» (Details) | idem | `gmp-advanced-place-details`. |
| Proxy Edge Function `google-places` | Acciones `discover`, `info`, `photo*`, `place`, `match`, `name` dejan de usarse para mostrar | Se mantiene para **autocompletar** (permitido) y, si hace falta, **IDs** (`places.id` es gratis y exento de la restricción). Se conservan límites, cuotas y panel. |
| Guardado de `place_id` | Permitido | Se amplía (§3.2). |

**Lo que se conserva:** mapa de Google, descubrimiento por reseñas de gluten, fotos de Google, autocompletar, información de establecimiento, base propia y verificación, cuatro idiomas, identidad visual (los elementos admiten personalización de estilo con propiedades CSS, dentro de lo que Google permita sin alterar atribuciones).

## 4. Qué se pierde o cambia (con honestidad)

- **No leer ni almacenar el texto de reseñas de Google.** Se pierde el motor propio de señales («evidencia X de Google») que usa `classification`/`summarizeReviews` sobre texto de Google. Ese texto no puede alimentar un ranking visible en el EEA por la vía Places API. Lo que queda: lo que Google filtre por `query`, el recuento `searchReviewsCount` (a confirmar) y el resumen IA mostrado.
- **Menos control visual:** componentes de Google con estilos limitados; los avisos de Google no se pueden ocultar.
- **El control de gasto cambia:** los elementos llaman **directamente del navegador a Google** con una clave de navegador restringida por referente. Nuestro proxy **no ve** esas llamadas: no hay `rate limit` ni `api_consume` por actor. Quedan: **cuotas de Cloud por API** (comprobar que existen para «Places UI Kit»), alertas de presupuesto (no detienen), un **interruptor global** (flag en `app_settings` que desactive el descubrimiento en vivo) y **contadores de cliente** informativos (se pueden saltar).
- **Dependencia de un servicio recién GA**: cambios de comportamiento semanales (canal `weekly`).

## 5. Coste con UI Kit (hipótesis de uso; modelo propio)

Mismos perfiles de `docs/viabilidad-economica.md` §3. Dos hipótesis sobre cómo se factura una lista: **(a) optimista**: un `AdvancedPlaceSearch`/`List` = 1 evento Pro (lo que dice «per component instantiation»); **(b) pesimista**: cada ítem de la lista cuenta como un evento (≈ 10 por búsqueda). Mapa con −40 % cargas; autocompletar por sesión del UI Kit (10/1.000).

| Usuarios | Perfil medio, UI Kit (a) | UI Kit (b) | Places API actual optimizado (referencia, **no permitido en EEA**) |
|---|---|---|---|
| 100 | 0 | 13 | 4 |
| 1.000 | 40 | 355 | 315 |
| 10.000 | 977 | 3.237 | 4.656 |
| 50.000 | 4.903 | 10.153 | 22.082 |

(USD/mes. Perfil alto a 10.000: (a) 3.777, (b) 8.142.)

Rentabilidad (hipótesis (a); gratuitos con 3 búsquedas/mes; 15 % comisión supuesta; sin Supabase ni impuestos). Coste por usuario gratuito ≈ 0,06 USD/mes a escala. Resultado neto, USD/mes:

| Usuarios · conversión | Coste | 2,99 € | 4,99 € | 7,99 € |
|---|---|---|---|---|
| 1.000 · 5 % | 21 | +107 | +192 | +319 |
| 10.000 · 2 % | 649 | −141 | +199 | +709 |
| 10.000 · 5 % | 719 | +552 | +1.402 | +2.677 |
| 50.000 · 2 % | 3.622 | −1.080 | +620 | +3.170 |

Conversión de equilibrio (a) a 10.000 usuarios: ~1,6 % a 4,99 €. **Con la hipótesis (b) el modelo se parece al del Places API y exigiría las conversiones del estudio anterior (~7 %).** La diferencia entre (a) y (b) es **la incógnita económica nº 1** y se resuelve con una prueba barata (§6).

## 6. Prueba técnica recomendada antes de decidir (coste previsto 0 USD)

Dentro de los 5.000 eventos gratis mensuales de UI Kit Pro, en una **página aislada** (no en la app) con un proyecto de pruebas:
1. Instanciar un `AdvancedPlaceSearch` con `text-query` «gluten free» y 20 resultados; mirar en *Cloud Billing → informes por SKU* cuántos eventos «Places UI Kit Pro» genera (1 o ~20).
2. Comprobar que `searchReviewsCount`/`searchMediaCount` están disponibles **por ítem** de un Search/List (o solo en Details).
3. Comprobar que el orden de resultados con «gluten free» se parece al de Google Maps.
4. Comprobar qué expone `places[]` (id, location…) y que no hace falta `fetchFields`.
5. Medir peso/latencia en móvil y comportamiento de `weekly`.
6. Confirmar que existe cuota diaria configurable para el servicio.
Sin ejecutar esto no se puede cerrar el §5; **no la he ejecutado** (no se ha generado consumo).

## 7. Aspectos legales a confirmar con Google (no los puedo resolver desde la documentación)

1. ¿`searchReviewsCount`/`searchMediaCount` pueden usarse para **ordenar o puntuar** restaurantes en la interfaz (en sesión)? Es un dato derivado de contenido de Google, no mostrado literalmente.
2. ¿Se pueden usar objetos `Place` de `placeSearch.places` (id, location) para pintar **nuestros** pines y abrir **nuestra** ficha? El ejemplo oficial lo hace; la parte «ficha propia con datos de Google» no.
3. ¿Se puede guardar y mostrar **la valoración global o recuentos** (no permitido guardar; mostrar en sesión sí sería lo habitual)? Mantener fuera de la base propia.
4. Si Google restringe el uso del UI Kit para «recomendación» (p. ej. mezclar ranking propio con el de Google) o exige que la lista de Google **no se reordene**.
5. Persistir mis propios **derivados** (p. ej. «este local se detectó con gluten») se considera guardar contenido de Google: **no hacerlo**; solo `place_id` y lat/lng ≤ 30 días.
6. Si ofrecer «premium» con límites sobre el contenido de Google afecta a las condiciones (en principio no: se limita el uso de nuestro servicio).

Canal: Google Maps Platform Support / «Contact sales» (el FAQ EEA indica que para dudas de contrato o servicio hay soporte).

## 8. Límites free/premium con esta arquitectura

Principio intacto: **la información crítica de seguridad alimentaria nunca se restringe** (sello SafeBite, evidencias, avisos, caducidad, enlace a Google Maps), porque no cuesta Google.
- Descubrimiento en vivo (instanciar Search): gratis 3/mes (≤1/día) · premium 60/mes. Si se agota, se muestran los locales **verificados SafeBite** (lista UI Kit de `place_id` guardados cuesta 1 evento Pro; se puede servir con la ficha propia y enlace a Google Maps si se quiere coste 0).
- Fichas Details: gratis 20/día de fricción baja · premium sin límite razonable.
- **Control**: solo en cliente + interruptor global + cuota de Cloud (ver §4). Es un cambio respecto al diseño actual (límites en servidor): **soft limits**.

## 9. Beta de 100 usuarios en el EEA

- Coste esperado: **0 USD** (perfil medio; 100 usuarios no llegan a 5.000 eventos Pro) hasta ~**10–125 USD** en el peor caso, según (a)/(b).
- Cuotas Cloud diarias por API si existen; alertas de presupuesto 5/10/25 USD (avisan, no detienen); interruptor global.
- Registrar en la beta (con consentimiento y sin datos personales) recuentos de instanciaciones y `gmp-load` para validar la hipótesis (a)/(b).
- Mantener el proxy solo para autocompletar y administración; conservar RLS, rate limits, cuotas atómicas y panel para lo que siga pasando por él.
- **No cambiar la facturación a otro país ni crear otra cuenta para esquivar las EEA ToS**: el contrato lo define la facturación real de la persona que contrata.

## 10. Decisión recomendada

1. **No implementar todavía.** Hacer primero la prueba del §6 y consultar el §7 con Google.
2. Si la prueba confirma (a) y los recuentos por ítem, **migrar la capa de visualización a UI Kit** (mapa de Google, Advanced Place Search con `query="gluten"`, lista de `place_id` verificados, fichas Advanced Details) manteniendo la verificación SafeBite como núcleo diferencial.
3. Si no se puede leer ningún dato de reseñas, el **diferenciador de SafeBite** pasa a ser la **verificación propia + gluten-filter de Google mostrado**, no un análisis propio de texto de Google.

## 11. No verificado

Billing real por ítem (a/b); `searchReviewsCount` por ítem; orden de resultados; cuotas del servicio; si el aviso pre-GA es residual; precio real en la cuenta (descuentos, «upcoming changes»); costes de Supabase; todos los perfiles de uso y conversión (hipótesis); comisiones de tienda (15 % supuesta).
