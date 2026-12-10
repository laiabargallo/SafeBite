# Prototipo Places UI Kit · resultados, hallazgos y funcionalidades confirmadas/pendientes

> Fecha de los datos: 2026-12-09. Prototipo: `prototypes/ui-kit-eea/` (instrucciones en su `README.md`). Borrador para Google: `docs/consulta-google-support.md`.
> **Importante — qué se ha ejecutado y qué no:** no se ha hecho **ninguna petición a Google** (no hay clave autorizada). Lo ejecutado es (1) pruebas unitarias de la lógica, (2) una prueba extremo a extremo del cableado con **componentes simulados** y datos sintéticos, y (3) lectura de la documentación oficial. **Nada de lo que depende del comportamiento real de Google (recuentos, facturación, ranking, renderizado) está medido**: está marcado como *pendiente*.

## 1. Resultados disponibles

| Prueba | Resultado |
|---|---|
| `npx vitest run prototypes` (contadores, presupuesto, matriz de términos, `redact`, CSV, datos de prueba) | 14/14 correctas |
| `e2e-mock.mjs` (escritorio 1440×900 y móvil 390×844; modo simulado) | 19/19 correctas: marcadores = resultados; datos de prueba etiquetados; batería de 10 acciones registrada; mover el mapa no instancia ni actualiza; matriz con los 8 términos; presupuesto bloquea; 0 errores de página; **0 peticiones fuera de localhost** |
| Aplicación principal (`tsc -b`, `oxlint`, `vitest`, build) | sin cambios; ver §8 |

Capturas (**del modo simulado**, no de Google): `prototypes/ui-kit-eea/screenshots/mock-*.png` (resultados, ficha, lista SafeBite, diagnóstico, términos; móvil). Sirven para revisar la distribución de la página, no el aspecto de los componentes de Google.

## 2. Descubrimiento por términos: qué dice la documentación y qué queda por medir

| Pregunta | Lo que se sabe (fuente oficial) | Estado |
|---|---|---|
| ¿Se puede **filtrar reseñas y fotos por un término**? | Sí: `<gmp-place-reviews query="…" rank-preference="newest">` y `<gmp-place-media query="…">` «solo muestran reseñas/medios que mencionan» el término; en Advanced Search, Details y List (nivel **Pro**). | Documentado; **pendiente de ver en real** |
| ¿Se encuentran restaurantes que **no se anuncian** sin gluten pero tienen reseñas? | Diseño del prototipo: modo A («restaurantes» + filtro de reseñas) frente a modo B («restaurantes <término>» en la consulta). El filtro `query` actúa **dentro de cada local**, no es un buscador de locales por contenido de reseñas; la selección de locales la hace la consulta de texto de Google. | **Pendiente**: comparar A/B en las 3 ciudades |
| ¿Varios términos a la vez? | La documentación define `query` como **una cadena**; no describe operadores. El experimento prueba 3 combinaciones («gluten celiac», «gluten OR celiac», «gluten\|celiac») y compara con el máximo/suma de los términos simples. | **Pendiente**; no se debe suponer OR |
| ¿`searchReviewsCount` disponible por restaurante de una lista? | Se documenta en la guía de Advanced Place Details (leer tras `gmp-load`). **No aparece en la referencia de clases consultada** (0 apariciones). El evento `gmp-load` **no burbujea** (referencia) y los ítems se renderizan dentro del elemento lista, sin propiedad pública documentada por ítem. El prototipo comprueba solo lo público: propiedad en el elemento lista y eventos recibidos. | **Previsión: no por ítem de lista**; sí por Advanced Place Details individual (1 evento Pro por local). **Pendiente de confirmar** |
| ¿Se distinguen locales con y sin coincidencias con propiedades públicas? | Con un Details por local: `searchReviewsCount > 0`. Visualmente: el filtro muestra solo reseñas coincidentes. Sin recuento por ítem, **ordenar o marcar una lista de 20 costaría 20 eventos Pro** (≈ 0,10 USD sin tramos) en vez de 1. | **Pendiente** |
| Uso del recuento | No se usa como garantía: la interfaz y los textos lo indican («no es una garantía de seguridad»). | Cumplido en el prototipo |
| Scraping / Shadow DOM / endpoints privados | **No se usa nada de eso.** Solo atributos, propiedades y eventos documentados, DOM propio de la página y Performance API del navegador. | Cumplido |

**Consecuencia de diseño probable (a confirmar):** si el recuento solo existe por Details, el patrón económico es «1 lista Pro para descubrir con el filtro de reseñas visible + Details solo para el local abierto», dejando la señal de gluten al **contenido filtrado que dibuja Google**, no a un ranking propio.

## 3. Facturación: qué se puede y qué no se puede medir desde la página

**Tres niveles (el panel de Diagnóstico los separa):**
1. **Instanciaciones**: componentes de nivel superior que crea la página (`gmp-advanced-place-search`, `-list`, `-details`, autocompletar). Los hijos de contenido (`gmp-place-name`, `-rating`, `-media`, `-reviews`…) se cuentan aparte y **no** suman.
2. **Actualizaciones**: cambios de atributos/propiedades que la página hace sobre componentes ya creados (`text-query`, `max-result-count`, `query`, `place`…). *Si Google las factura o no es justo la incógnita.*
3. **Red observada** (Performance API; solo host y ruta, nunca la clave): peticiones que el navegador hace hacia hosts de Google, agrupadas por tipo con una heurística (`maps-js`, `places-ui`, `photo`, `tiles`, `other`). No equivale a facturación: Google dice que las llamadas subyacentes no se cobran aparte.
4. **Facturado real**: solo Cloud Billing → Reports → por SKU. El panel exporta CSV/JSON para cotejarlo.

**Lo que dice la documentación oficial:** «billed per component instantiation, not based on the Places API data»; «no additional cost associated with any underlying API calls»; SKU «Places UI Kit (Advanced)» 5 USD/1.000 con 5.000 gratis (lista global, 2026-11-19); y, en otro apartado, que la cuota «UI Kit Query» cuenta *«requests from the Place Details and Place Search elements»* (6.000/min por proyecto). **No describe** qué ocurre al cambiar atributos, re-renderizar o repetir.

**Las 10 acciones pedidas — expectativa documental y qué medir** (hipótesis (a): solo la instanciación factura; (b): también ciertos cambios o ítems). Los números reales están *pendientes*; el panel los registra por acción:

| Acción (batería) | Instanciaciones esperadas | Actualizaciones | Hipótesis (a) / (b) para facturación |
|---|---|---|---|
| Cargar el mapa | 0 UI Kit (1 carga Dynamic Maps, aparte) | 0 | 1 carga de mapa (7 USD/1.000 tras 10.000 gratis) |
| Buscar una zona (5) | 1 Search | 0 | 1 / 1 (¿o 5?) |
| Mostrar 10 y 20 | 0 (mismo elemento) | 1 + 1 (`max-result-count`) | 0 / 1 cada cambio |
| Cambiar el filtro de reseñas | 1 (recrea plantilla) | 0 | 1 / 1; en Details sería 0 inst. y 1 act. |
| Abrir ficha | 1 Details (la primera vez) | 0 | 1 / 1 |
| Mostrar fotografías | 0 (van dentro de los componentes) | 0 | 0 adicionales (doc.) |
| Cambiar de ciudad | 1 Search nuevo | 0 | 1 / 1 |
| Repetir búsqueda (mismo elemento) | 0 | 1–2 | 0 / 1 (¿caché?) |
| Repetir búsqueda (recreando) | 1 | 0 | 1 / 1 |
| Mover el mapa | 0 | 0 | 0 (no se busca de nuevo) |
| Volver a una ficha anterior | 0 | 1 (`place`) | 0 / 1 |

Cada fila se verificará comparando el delta de la batería con el delta del informe de Cloud Billing por SKU (puede tardar horas). **No se asume que el coste sea 0**.

## 4. Rentabilidad: corrección del estudio anterior

Errores corregidos en `docs/viabilidad-economica.md` y `docs/places-ui-kit-eea.md` (script reproducible: `node scripts/profit.mjs`):
1. **IVA omitido.** Los precios de suscripción al consumidor en España incluyen **21 % de IVA** (supuesto: precio final con IVA). El ingreso neto se calculaba sobre el precio bruto: sobrestimaba el ingreso un **21 %**. Ingreso neto por suscriptor/mes (USD, 1 EUR = 1 USD supuesto): 2,99 € → 2,54 (antes) → **2,10**; 4,99 € → 4,24 → **3,51**; 7,99 € → 6,79 → **5,61**.
2. **Comisión de tienda.** Se mantiene 15 % como escenario base y se añade **30 %** (tarifa habitual del primer año en tiendas móviles; *no verificado aquí*). Pagos web con pasarela suelen ser menores.
3. **Premium que agota su tope.** Se asumía un premium «típico» (12 búsquedas/mes). Con Places API un premium que usa **60 búsquedas** cuesta **≈ 4,24 USD/mes** frente a un ingreso neto de 3,51–5,61 → **margen negativo a 4,99 €**. Se añade la columna «premium al tope».
4. **Definición de conversión.** Se aclara: *suscriptores de pago / usuarios activos mensuales* (no instalaciones).
5. **El modelo UI Kit** pasa a mostrarse con las dos hipótesis de facturación (a) y (b), no solo la favorable.
6. Siguen **excluidos**: Supabase (precios no verificables desde el entorno), dominio, impuestos sobre beneficios, tipo de cambio real (1:1 supuesto).

**Conversión necesaria para el equilibrio** (con IVA 21 % y comisión 15 %; entre paréntesis, comisión 30 %). «Al tope» = premium usando 60 búsquedas al mes:

| Modelo · usuarios | 2,99 € | 4,99 € | 7,99 € | 7,99 € al tope |
|---|---|---|---|---|
| Places API (referencia, no EEA) · 1000 | 10,9 % (16,6 %) | 5,0 % (6,5 %) | 2,8 % (3,5 %) | >60 % (>60 %) |
| Places API (referencia, no EEA) · 10.000 | 24,5 % (40,7 %) | 9,8 % (13,3 %) | 5,1 % (6,6 %) | 33,0 % (>60 %) |
| Places API (referencia, no EEA) · 50.000 | 21,6 % (31,9 %) | 9,7 % (12,8 %) | 5,2 % (6,7 %) | 14,2 % (21,5 %) |
| UI Kit (a) 1 evento/lista · 1000 | 0,8 % (0,9 %) | 0,5 % (0,5 %) | 0,3 % (0,4 %) | 0,3 % (0,4 %) |
| UI Kit (a) 1 evento/lista · 10.000 | 3,3 % (4,1 %) | 1,9 % (2,3 %) | 1,2 % (1,4 %) | 1,3 % (1,6 %) |
| UI Kit (a) 1 evento/lista · 50.000 | 3,6 % (4,5 %) | 2,1 % (2,6 %) | 1,3 % (1,6 %) | 1,4 % (1,8 %) |
| UI Kit (b) ~10 eventos/lista · 1000 | 15,9 % (22,4 %) | 7,5 % (9,8 %) | 4,2 % (5,3 %) | 11,5 % (20,7 %) |
| UI Kit (b) ~10 eventos/lista · 10.000 | 14,5 % (19,2 %) | 7,5 % (9,5 %) | 4,4 % (5,4 %) | 7,2 % (9,4 %) |
| UI Kit (b) ~10 eventos/lista · 50.000 | 8,2 % (10,4 %) | 4,6 % (5,7 %) | 2,8 % (3,4 %) | 3,5 % (4,5 %) |

Lectura: el **cambio de IVA y comisión eleva el equilibrio ~30–40 %** respecto al estudio anterior (p. ej. Places API a 10.000 usuarios y 4,99 €: **7,4 % → 9,8 %**). Con UI Kit el resultado depende casi por completo de **(a) frente a (b)**: 1,9 % si una lista cuenta como un evento; 7,5 % si cada local cuenta. Por eso la prueba de facturación va **antes** que cualquier migración. Todas las conversiones son hipótesis de mercado.

## 5. Grado de personalización (de la referencia oficial «CSS properties» y la referencia de clases)

| Aspecto | Qué se puede (documentado) | Qué no / sin confirmar | En el prototipo |
|---|---|---|---|
| **Colores** | ~20 propiedades `--gmp-mat-color-*` (superficie, texto, primario, positivo/negativo, contenedores, borde decorativo…), `--gmp-star-rating-color`, `--gmp-popular-times-*` | No hay tema por componente interno | Paleta SafeBite aplicada con esas variables |
| **Tipografía** | `--gmp-mat-font-family` y escala (`-display-small`, `-title-small/medium`, `-body-small/medium`, `-label-*`) | Los valores esperados de los tokens `-font-*` no están descritos en lo consultado | Solo `--gmp-mat-font-family` (Inter/Bricolage/sistema) |
| **Tarjetas y bordes** | `--gmp-card-border-radius`, `--gmp-button-border-radius/-width/-color`, `--gmp-dialog-border-radius`, `--gmp-thumbnail-border-radius`, color del contenedor | Sombras y rellenos no documentados | Radio ajustable con deslizador |
| **Espaciado** | `--gmp-mat-spacing-extra-small…extra-large` (margen/relleno interno) | Alcance exacto sin comprobar | Aplicado small/medium/large |
| **Distribución** | `orientation` (vertical/horizontal), `truncation-preferred`, `attribution-position`; contenido y **orden** de elementos vía `<template slot="details-item">` (nombre, valoración, dirección, fotos, reseñas, botones `gmp-place-link`) | La estructura interna de la tarjeta de Google no se puede reescribir | Plantilla con nombre, valoración, dirección, fotos y reseñas |
| **Fotografías** | Elemento `gmp-place-media` (`lightbox-preferred`, `query`), radio de miniatura | Tamaño/recorte de fotos no configurable en lo consultado | Con `query` y lightbox |
| **Móvil** | Los componentes admiten ancho fluido; `orientation=horizontal` | **Sin comprobar** en real | Maquetación responsive de la página (capturas simuladas) |
| **Atribución** | Se puede **posicionar** y elegir colores claro/oscuro (`gmp-place-attribution`) | **No se puede quitar ni alterar** (SST §16.1) | Respetada; contenido propio en tarjeta aparte con etiqueta «DATO DE PRUEBA» |

Conclusión provisional: la identidad SafeBite (paleta cálida, tipografía, radios, espaciado) **se puede acercar bastante**; la **estructura de la tarjeta, la atribución y los avisos de Google no**. Falta ver el resultado real (la captura simulada no lo demuestra) y probar en un móvil.

## 6. Tabla de funcionalidades

| Funcionalidad | Estado | Evidencia |
|---|---|---|
| Página independiente, sin tocar la app ni `main` | Confirmado | Carpeta `prototypes/`, sin cambios en `src/` |
| Google Maps como mapa principal | **Cableado listo; pendiente en real** | `gmp-map` + `innerMap`; simulado |
| Buscador de ciudades/ubicaciones | Cableado (Basic Place Autocomplete + 3 atajos); pendiente en real | Evento `gmp-select` documentado |
| Advanced Place Search por texto y zona visible | Cableado; pendiente en real | Atributos de la referencia |
| Advanced Place List con `place_id` de prueba | Cableado; pendiente en real | Atributo `places` documentado |
| Advanced Place Details | Cableado; pendiente en real | Guía |
| Fotos reales con componentes oficiales | **Pendiente** (la Demo Key **no** da fotos ni reseñas de usuarios) | Guía de Demo Key |
| Reseñas filtradas por término | Documentado; pendiente en real | Guía (`query`) |
| Marcadores sincronizados | Cableado lista→marcador y marcador→ficha; **marcador→elemento de lista no hay API pública** | Referencia (`gmp-select`, `places`) |
| Verificaciones SafeBite de prueba, identificadas | Confirmado en simulado | e2e |
| Recuento por restaurante en lista | **Previsión negativa; pendiente** | `gmp-load` no burbujea |
| Varios términos en una consulta | **Pendiente** (sin sintaxis documentada) | — |
| Panel de diagnóstico (3 niveles) y batería | Confirmado en simulado; **cifras reales pendientes** | e2e |
| Facturación por instanciación | Documentado; **no medido** | §3 |
| Personalización visual | Documentada (§5); sin comprobar en real | — |
| Clave sin versionar, tope de presupuesto, sin peticiones sin autorizar | Confirmado | e2e: 0 peticiones externas |
| Cuotas UI Kit editables por día | **No verificado** (requiere tu consola) | README paso 4 |
| Cumplimiento EEA del modelo | Compatible con el texto de §15.3/§16 (UI Kit exento); **sin confirmación de Google** | `docs/consulta-google-support.md` |

## 7. Qué necesito de ti para la parte real
1. Crear el proyecto de pruebas y la clave restringida (README, opción 2) — **o** decirme si prefieres empezar con la Maps Demo Key para validar solo el cableado (sin reseñas/fotos).
2. Ejecutar tú el prototipo con tu clave (no la compartas conmigo ni la pegues en el repositorio), correr batería y experimento, y exportar CSV/JSON (la clave se redacta).
3. Revisar y enviar el borrador a Google.
Con esos datos cerraré las filas «pendiente».

## 8. Verificación de la aplicación principal
`npx tsc -b`, `npm run lint`, `npm test` y `npm run build` (ver el commit): la app no se ha modificado; solo se añadieron `prototypes/`, `scripts/profit.mjs`, tres documentos y una línea de `.gitignore`.

---

## Pruebas reales con un proyecto independiente (10–11 dic 2026)

> Proyecto de Google Cloud de pruebas, clave restringida por referente a `localhost:8080` y a **Maps JavaScript API + Places UI Kit**, cuota diaria «Places UI Kit – Advanced Query Requests per day» fijada en 150, tope de página 40–60. Biblioteca cargada: `google.maps.version` **3.67.4d** (canal `weekly`). Sin presupuesto de alertas (el usuario lo descartó); la protección real fue la cuota y el tope de la página. **Las cifras de facturación siguen pendientes** (Cloud Billing tarda 24–48 h).

| # | Prueba | Resultado real | Estado |
|---|---|---|---|
| 1 | Restaurantes en Tarragona, Reus, Barcelona | Las tres búsquedas (modo A, 10 resultados) devolvieron tarjetas con fotos y reseñas reales y marcadores sincronizados. Valoración visual del usuario: «va todo perfecto». No hay capturas reales en el repositorio. | **Confirmado** (cualitativo) |
| 2 | Genérica vs «restaurantes <término>» (Tarragona, 10) | Solape de ids A↔B: «gluten» 11 %, «sin gluten» 11 %, «gluten free» 0 %; «sense gluten» devolvió solo **3** resultados (0 % de solape). Es decir, añadir el término a la consulta de texto **cambia mucho** el conjunto devuelto. No dice si esos locales tienen reseñas sobre gluten. | **Confirmado** (listas) |
| 3 | Locales no anunciados con reseñas de gluten | Requiere recuentos fiables. | **No concluyente** |
| 4 | `searchReviewsCount` por local sin abrir fichas | **No obtenible en este proyecto**: el contenedor `gmp-advanced-place-details` carga (≈0,3–0,4 s) pero `gmp-place-reviews` **no emite `gmp-load`** y el valor leído es el 0 por defecto. Idéntico con el marcado exacto de la documentación («coffee») y con un término de control («pizza»). La consola avisa: «`<gmp-place-reviews>`/`<gmp-place-media>` está intentando usar propiedades avanzadas en un componente no avanzado». Sin `gmp-error`, sin peticiones fallidas en la pestaña Red. El entorno tiene definidos los elementos y las propiedades (`query`, `searchReviewsCount`, `searchMediaCount`). | **No funciona (causa sin determinar)** |
| 5 | Mostrar solo coincidencias | Depende de la prueba 4. | **No evaluable** |
| 6 | Ordenar por relevancia | Depende de la prueba 4. | **No evaluable** |
| 7 | es / ca / en | Solo comparado el solape de listas (prueba 2). Sin recuentos no se mide la presencia en reseñas. | **Parcial** |
| 8 | Eventos facturables | Instanciaciones contadas por la página: p. ej. 12 en una prueba completa (1 mapa + 1 búsqueda + 10 detalles). La cuota diaria de Google «Advanced Query Requests per day» existe, es **editable** y sube con el uso (41 consumidas en el momento de la captura). Cifra facturada: **pendiente** (Cloud Billing, 24–48 h). | **Pendiente** |
| 9 | Aspecto real | Tarjetas, fotos, reseñas y mapa se muestran con el estilo de Google; valoración positiva del usuario. | **Confirmado** (cualitativo) |
| 10 | Móvil | No probado. | **Pendiente** |

**Hallazgos sobre cuotas:** existen cuotas **por día** y **por minuto** para «Places UI Kit – Advanced Query Requests» (6.000/min por defecto, editable); también «Query» y «Session». Las de «per user» figuran como ilimitadas. Esto **resuelve** la duda de si se podía poner un tope diario al UI Kit avanzado.

**Errores propios corregidos durante la prueba (no son de Google):** (1) la primera versión leía el recuento tras un tiempo de espera y aceptaba el 0 por defecto; (2) `query` se fijaba en un elemento sin conectar; (3) los elementos de escaneo se recortaban a 80 px y no se veían; (4) una caché antigua del navegador sirvió un `proto.js` viejo. Todo ello está corregido, y la prueba mínima con el ejemplo literal de la documentación elimina la duda de construcción.

**Conclusión provisional para la pregunta central** (¿puede SafeBite automatizar el descubrimiento de restaurantes con reseñas de gluten sin abrir cada fila?): **hoy no está demostrado**. Lo que sí funciona: buscar restaurantes por zona y por texto (y la búsqueda con término cambia el conjunto), mostrar fotos y reseñas reales con componentes oficiales y gestionar cuotas diarias. Lo que **no** hemos podido obtener: el filtro de reseñas por `query` ni su recuento, porque Google trata los elementos como no avanzados en este proyecto. Hay que preguntarlo a Google (ver `docs/consulta-google-support.md`, pregunta 0) antes de basar nada en ello. El recuento, aun si funcionara, **no es una garantía de seguridad** para personas celíacas.
