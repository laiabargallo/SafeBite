# SafeBite · Estudio de viabilidad económica y propuesta de optimización (Google Maps + Places)

> **CORRECCIÓN (2026-12-09, ver `docs/prototipo-ui-kit-resultados.md` §4 y `node scripts/profit.mjs`):** las tablas de rentabilidad de este documento **omitían el IVA (21 %)** del precio al consumidor, usaban una sola comisión (15 %) y un premium «típico» sin considerar el que agota su tope. Corregido, el ingreso neto por suscriptor baja un 21 % y la conversión de equilibrio sube: p. ej. Places API a 10.000 usuarios y 4,99 € pasa de **7,4 % a 9,8 %** (12,8–13,3 % con comisión 30 %). Para el EEA este modelo **no es aplicable** (ver `docs/places-ui-kit-eea.md`). Usa las cifras corregidas.

> Estado: **estudio y propuesta. No se ha cambiado código, arquitectura ni proveedor, ni se ha publicado nada.**
> Premisa estratégica (decidida por el responsable del proyecto): **Google Maps sigue siendo el mapa principal** y el descubrimiento se basa en Google Places (reseñas de gluten, fotos, autocompletado, información). La base propia y la verificación SafeBite son un complemento.
> Precios: lista oficial **global, USD por 1.000 eventos**, «Last updated 2026-11-19», consultada 2026-12-09 (ver `src/costs.ts`). No se han inventado tarifas. Lo que no se ha podido verificar está en el §12.

## 0. Resumen ejecutivo

1. **Hallazgo crítico, previo a la economía: las condiciones del EEA (§8).** Si la cuenta de facturación de Google Cloud tiene dirección en el Espacio Económico Europeo y el proyecto es nuevo (o se modifica «materialmente») desde el 8-jul-2025, los *Places API Permitted Uses* de Google **no incluyen** «descubrir restaurantes» y prohíben mostrar contenido de Places API (reseñas, fotos, nombre, dirección…) **sobre o junto a cualquier mapa, Google Maps incluido**. La vía permitida es **Places UI Kit** (componentes que dibuja Google). Hay que averiguar **antes de invertir en optimizar** en qué situación está el proyecto de Google Cloud de SafeBite. Es la decisión de mayor impacto de todo el documento.
2. **Economía (con precios oficiales y supuestos propios, no medidos):** el coste lo dominan las **búsquedas con reseñas** (Text Search *Enterprise + Atmosphere*, 40 USD/1.000 tras el tope gratuito) y las **imágenes de fotos** (7 USD/1.000). Las reseñas dentro de una búsqueda son baratas *por local* (1 evento = hasta 20 locales ≈ 0,002 USD/local; con Details serían 0,025 USD/local): **mantener reseñas y fotos es compatible con la viabilidad si se controla el número de búsquedas en vivo**.
3. **Beta de 100 usuarios: coste esperado 0–4 USD/mes (perfil medio) y como mucho ~125 USD/mes si los 100 fueran usuarios intensivos.** Cabe en los topes gratuitos por SKU. Se propone un techo duro de 25 USD/mes mediante cuotas de Google.
4. **Sin ingresos, no escala:** a 10.000 usuarios activos/mes con gratuitos ilimitados el coste modelado es ~4.700 USD/mes (perfil medio, con optimizaciones). Con **límites a gratuitos + suscripción premium** se acerca al equilibrio con ≥7–10 % de conversión a 4,99 €/mes, o ≥4–5 % a 7,99 €/mes (§10). Son hipótesis de mercado, no datos.
5. **Las suscripciones de Google Maps Platform casi no ayudan** (§4): excluyen los SKU *Enterprise* y no listan las fotos de Places; solo compensan el mapa dinámico a partir de ~24.000 cargas/mes.
6. **Ahorros sin quitar reseñas ni fotos (§5–§7):** reutilizar las reseñas que ya llegaron en la búsqueda (hoy «Qué dice Google» repite una petición *Enterprise + Atmosphere*), añadir `reviewSummary` a la búsqueda (mismo SKU, coste 0), guardar `place_id` (permitido) para no localizar locales cada vez, sesiones de autocompletar bien cerradas, un único mapa por sesión. Ahorro modelado: **~15–35 %** según perfil. Es un ahorro real pero **insuficiente por sí solo**: la palanca grande es el límite de búsquedas en vivo por usuario.

## 1. Revisión de los supuestos del estudio anterior (`docs/google-costs.md` §4, `src/costs.ts`)

Todos son **supuestos míos, no mediciones**. Debilidades:

| Supuesto anterior | Problema |
|---|---|
| 4 búsquedas/usuario/mes | Probablemente bajo para viajeros celíacos en activo (varias ciudades, varias cenas). Un usuario intensivo puede hacer 15+. |
| 1,5 peticiones de descubrimiento por búsqueda | Depende de cuánto pulse «Buscar más» (cada pulsación = 2 peticiones). Sin datos. |
| 6 fotos/búsqueda | Depende del límite `PHOTO_LIMIT` (8) y del scroll real. |
| 12 autocompletar/usuario | No distingue sesiones cerradas (gratis) de abandonadas (por petición). |
| 4 «localizar place_id»/usuario | Se sobreestima: el `place_id` es cacheable de forma indefinida; el coste real es por **local nuevo**, no por usuario. |
| Una media única | Los costes no son lineales (topes gratuitos por SKU y tramos) y los usuarios intensivos pesan mucho más que la media. |
| «MAU» sin definir | Se debe medir *usuarios activos que usan Google en vivo*, no instalaciones. |

**Plan de medición en la beta** (ya hay infraestructura: `api_usage_daily`, panel «Consumo y costes»): registrar por actor-hash y día búsquedas, `expand`, fotos, info, autocompletar, clics POI; calcular percentiles p50/p90/p99 por usuario y sustituir los perfiles de abajo. Hasta entonces, usar **rangos**, no cifras puntuales.

## 2. Costes por funcionalidad y SKU

| Funcionalidad | Petición | SKU facturado | USD/1.000 (1.er tramo) | Tope gratis/mes |
|---|---|---|---|---|
| Descubrir con reseñas (hasta 20 locales por petición) | `searchText` con `places.reviews`, `rating` | Text Search **Enterprise + Atmosphere** | 40 | 1.000 |
| «Buscar más» (pág. 2 / otras consultas) | igual | igual | 40 | (el mismo) |
| Foto (imagen) | `photo_ref` + descarga | Place Details **Photos** | 7 | 1.000 |
| IDs de fotos | Details con máscara `photos` | Details Essentials (IDs Only) | 0 | ilimitado |
| «Qué dice Google» (reseñas + resumen) | Details `reviews,reviewSummary` | Details **Enterprise + Atmosphere** | 25 | 1.000 |
| Buscar por nombre (Enter) | `searchText` Pro | Text Search **Pro** | 32 | 5.000 |
| Localizar un local conocido (place_id) | `searchText` Pro | Text Search Pro | 32 | (el mismo) |
| Autocompletar | `autocomplete` | Autocomplete Requests (sesión cerrada con Details no-Essentials: **gratis**; abandonada: por petición) | 2,83 | 10.000 |
| Elegir sugerencia / clic en POI | Details Pro | Details Pro (con sesión: se factura **Enterprise + Atmosphere**, «regardless of the fields requested», y el autocompletar es gratis) | 17 / 25 | 5.000 / 1.000 |
| Mapa | carga de Google Maps JS | Dynamic Maps | 7 | 10.000 |

Reglas oficiales relevantes: se factura el SKU **más alto** de la máscara; facturación **graduada** por tramos (≤100k, ≤500k, ≤1M, ≤5M, >5M); **no hay crédito general**: cada SKU tiene su tope gratuito; las alertas de presupuesto **no detienen** el gasto, solo las cuotas de API.

**Coste marginal aproximado por acción (por encima de topes):** una búsqueda en vivo completa ≈ 0,04 (petición) + 6 × 0,007 (fotos) ≈ **0,08 USD**; «buscar más» +0,08; «Qué dice Google» +0,025 (evitable, §6); autocompletar con sesión cerrada ≈ 0.

## 3. Escenarios de uso (por usuario activo y mes)

| Perfil | Búsquedas | Buscar más | Fotos/búsq. | Info | Autocompl. | Nombre/Localizar | Clics POI | Cargas mapa |
|---|---|---|---|---|---|---|---|---|
| **Bajo** (ocasional) | 2 | 10 % | 4 | 0,3/búsq. | 6 | 1 / 2 | 1 | 4 |
| **Medio** (= «después» anterior) | 4 | 25 % | 6 | 0,5/búsq. | 12 | 2 / 4 | 2 | 6 |
| **Alto** (celíaco viajero) | 15 | 40 % | 8 | 1,0/búsq. | 40 | 6 / 12 | 8 | 20 |

Coste mensual modelado (USD). «Actual» = código de la fase 3; «Optim.» = con las mejoras de §5–§7 (supuestos: 80 % de «info» servido con datos ya recibidos, −2 fotos/búsqueda no vistas, −30 % autocompletar, 40 % de sesiones abandonadas, −40 % cargas de mapa, localización de place_id ×0,1 al guardarlo):

| Usuarios activos | Bajo actual → optim. | Medio actual → optim. | Alto actual → optim. |
|---|---|---|---|
| 100 | 0 → 0 | 10 → 4 | 158 → 124 |
| 500 | 29 → 15 | 157 → 129 | 1.232 → 871 |
| 1.000 | 105 → 77 | 424 → 315 | 2.817 → 1.901 |
| 5.000 | 1.210 → 672 | 3.357 → 2.162 | 14.710 → 10.310 |
| 10.000 | 2.835 → 1.664 | 6.977 → 4.656 | 26.817 → 19.501 |
| 50.000 | 14.682 → 9.654 | 31.146 → 22.082 | 95.636 → 70.044 |

(Reproducible con el modelo de `src/costs.ts`; el script de este estudio vive en el scratchpad de la sesión, no en el repo. Salida redondeada. No incluye Supabase, dominio ni impuestos.)

Lectura: a 100 usuarios todo es casi gratis salvo el perfil alto; a partir de ~1.000 usuarios el coste es de cientos de dólares y **crece linealmente con las búsquedas en vivo y las fotos**.

## 4. Suscripciones oficiales de Google Maps Platform

Fuente: `developers.google.com/maps/billing-and-pricing/subscriptions` (consultada 2026-12-09).

| Plan | Cuota mensual | Llamadas combinadas | SKU incluidos relevantes para SafeBite |
|---|---|---|---|
| Starter | 100 USD | 50.000 | Dynamic Maps, Places, Geocoding (2 SKU) |
| Essentials | 275 USD | 100.000 | + Autocomplete Requests, Place Details Essentials, Static Maps… (20 SKU) |
| Pro | 1.200 USD | 250.000 | + **Text Search Pro, Place Details Pro, Nearby Search Pro**, Routes… (37 SKU) |

Condiciones: un único límite combinado; **no se bloquea** al superarlo (pasa a pago por uso para el resto del mes); un plan por cuenta de facturación; se puede cambiar o cancelar sin penalización (hasta 3 días hábiles para activarse); los topes gratuitos por SKU **no se aplican** a los SKU incluidos; avisos al 80/90/100 %. **Excluidos: los SKU Enterprise y los gratuitos ilimitados.**

**Qué significa para SafeBite:** nuestro gasto dominante es Text Search/Details **Enterprise + Atmosphere** (por las reseñas) y **Place Details Photos** (no figura en las listas de SKU incluidos que se muestran en la página): **ninguno entra en ningún plan**. Solo cubrirían Dynamic Maps, autocompletar y Pro. Punto de equilibrio de Starter: 100 USD fijos frente a (n − 10.000) × 7/1.000 → compensa a partir de **~24.000 cargas de mapa al mes** (~4.000 usuarios con 6 sesiones), ahorrando unos 100–200 USD/mes a 10.000 usuarios. Essentials/Pro no compensan con este perfil. **Conclusión: no suscribirse en la beta; revisar Starter cuando el mapa supere ~25.000 cargas/mes.** Para volúmenes grandes, contactar con ventas de Google (descuentos discrecionales; la página menciona «upcoming changes to discounts and credits»).

## 5. Optimización: máscaras de campos, fotos, sesiones, paginación, mapa

- **Máscaras (ya correctas):** descubrir pide justo lo necesario del nivel *Enterprise + Atmosphere*. Como **todos los campos del mismo SKU cuestan igual**, se puede **añadir `places.reviewSummary` a la búsqueda sin coste adicional** (mismo SKU que `reviews`, comprobado en la tabla de campos). Y **no** pedir campos de un SKU superior sin necesidad. La búsqueda por nombre y el detalle POI ya usan Pro (sin reseñas).
- **IDs gratis:** `places.id` es *Text Search Essentials (IDs Only)*, ilimitado y gratis. Útil para comprobar «¿esto ya está en SafeBite?» antes de pagar nivel superior (ver §7, opción B).
- **Fotos:** el coste es **por imagen pedida**, no por tamaño: mantener miniaturas (`PHOTO_LIMIT`, hoy 8) y pedirlas solo cuando entran en pantalla (ya hecho). Mejoras: pedir miniatura solo de las tarjetas visibles (−2/búsqueda), y en la ficha elegida pedir **una** foto de mayor tamaño en lugar de varias.
- **Sesiones de autocompletar:** una sesión que **termina en Place Details no-Essentials** deja las peticiones de autocompletar a coste 0, y se paga el Details terminal como *Enterprise + Atmosphere* (25) independientemente de los campos. Las sesiones **abandonadas** facturan cada petición. Con 3 caracteres mínimos y debounce se reducen las abandonadas. Terminar con **Details Essentials (IDs Only)** es el peor caso: las peticiones se facturan por separado.
- **Paginación:** `pageSize` ya es 20 (máximo, el más barato por local). Cada «Buscar más» es otra petición *Enterprise + Atmosphere*; mantener el tope de 6 pasos y que sea una acción explícita.
- **Mapa:** una carga por sesión (no recargar al navegar), mapa creado una vez, sin `Map` nuevos al cambiar de vista. Cada carga cuenta 7 USD/1.000 (tras 10.000 gratis).
- **Alertas ≠ tope:** el tope real son las **cuotas diarias por API** en Google Cloud (ya documentadas en `docs/google-cloud-setup.md`) más `api_limits` en Supabase.

## 6. ¿Se repiten consultas innecesariamente? (auditoría del cliente actual)

Revisado en `src/google.ts`, `src/App.tsx`, `supabase/functions/google-places/handler.ts`:

| Hallazgo | Estado | Acción propuesta |
|---|---|---|
| El descubrimiento ya recibe `reviews` y las analiza, pero **«Qué dice Google» vuelve a pedir** Details *Enterprise + Atmosphere* del mismo local | **Repetición real** | Reutilizar en memoria de sesión las reseñas y el `reviewSummary` recibidos en la búsqueda (permitido: es la misma sesión, sin almacenar). Solo ir a Details si el local no vino de la búsqueda actual. ≈ −80 % de esas llamadas. |
| La caché de área (15 min, máx. 6) y la de info (15 min) están **solo en memoria** | Correcto (política) | Mantener. |
| `placeById` en clic POI usa un `sessionToken` nuevo por clic | Inocuo (Details Pro directo), pero cada clic cuesta | Evitar repetir el mismo POI en la misma sesión (memoria de sesión). |
| Localizar `place_id` por local conocido (Text Search Pro) | `fetchPhoto` ya lo salta si el `place_id` es conocido | Persistir el `place_id` en la base propia al localizarlo (permitido de forma indefinida) → una localización por local para todos los usuarios. |
| Autocompletar: caché 5 min, sesión se renueva al elegir | Correcto | Subir a mín. 3 caracteres y debounce algo mayor; cerrar sesión siempre con Details no-Essentials. |
| Pasos de «Buscar más» | Máx. 6, explícito | Sin cambios. |
| Fotos | Límite configurable, perezosas, caché 20 min | Sin cambios; ajustar `PHOTO_LIMIT` por perfil (§9). |

No se ha ejecutado nada contra Google para esta comprobación (solo lectura de código).

## 7. Un único resultado → varios restaurantes y reseñas (dentro de las condiciones)

La petición de descubrimiento **ya devuelve hasta 20 locales con sus reseñas por 1 evento**; es la forma más barata de obtener reseñas. Cómo exprimirla sin violar condiciones:

- **Permitido:** usar los 20 resultados y sus reseñas durante la sesión (memoria), mostrar varios restaurantes y reseñas, y guardar **`place_id`** (indefinido) y **lat/lng (≤30 días)**. Atribución: autores de reseñas y fotos; logo de Google cuando no se muestre sobre un mapa de Google.
- **No permitido:** guardar reseñas, textos, fotos, ratings ni resúmenes de forma persistente, ni «pre-cargar» contenido. Ofrecer el análisis derivado persistido (p. ej. «la reseña dice gluten») **es zona gris** y requeriría validación legal: no se propone.
- **Opciones:** (A) *lo actual*, con reutilización en sesión (§6). (B) *Híbrida*: para locales **ya verificados en SafeBite**, mostrar la verificación propia (gratis) y pedir reseñas de Google solo cuando la persona abre la ficha. (C) *Solo IDs gratis* + Details por local elegido: **más caro por local** (25 vs ~2 USD/1.000 locales) salvo muy pocos clics, y pierde el descubrimiento por reseñas → **no recomendada**.

## 8. Condiciones específicas del Espacio Económico Europeo

Fuentes: `developers.google.com/maps/comms/eea/faq`, `cloud.google.com/terms/maps-platform/eea`, `…/eea/maps-service-terms` (§15), `…/eea-places-api-permitted-uses` (modificado 4-jun-2025), `developers.google.com/maps/documentation/javascript/places-ui-kit/overview`.

Hechos (de los textos oficiales):
1. **Quién se ve afectado:** proyectos vinculados a una cuenta de facturación **con dirección en el EEA** (España incluida).
2. **Desde el 8-jul-2025** se aplican las *EEA ToS*: se eliminan «No usar con mapas no-Google» y otras dos cláusulas; **pero** las *EEA Service Specific Terms* §15 dicen: de Places API (New y Legacy), salvo lat/lng y `place_id`, el cliente **no debe usar el contenido «con cualquier mapa»** (incluido un mapa de Google; «con» = mostrar sobre, junto o visualmente asociado, o enlazar) y **solo** puede usarlo para los *Permitted Uses*: autocompletado/búsqueda de direcciones, tiendas propias, CRM de ventas, notas/tareas asociadas a lugares, contexto de anuncios inmobiliarios, transacciones financieras, juegos, etiquetar lugares en redes sociales, rutinas de domótica. **«Descubrir restaurantes» no figura.**
3. **Excepción:** el **Places UI Kit** (componentes web: Place Search, Place Details con fotos y reseñas, Autocomplete, Place List) **no** está sujeto a esas restricciones y funciona con cualquier mapa. Precios oficiales: *UI Kit Query* 1 USD/1.000 (10.000 gratis), *UI Kit Pro* 5 USD/1.000 (5.000 gratis), *Autocomplete per session* 10 USD/1.000. El Place Details/Search «Essentials» muestra reseñas y fotos. La documentación indica que el UI Kit está en fase *Experimental (pre-GA)* en la página consultada, mientras el FAQ de EEA habla de disponibilidad general: **hay que confirmarlo en la consola**.
4. **Estado «sin modificar»:** un proyecto **creado antes del 8-jul-2025** puede seguir como estaba **mientras no se modifique materialmente** (usar nuevos campos o métodos, activar otro servicio GA, añadir otra plataforma, cambiar de mapa…). Son **no materiales**: cuotas, restringir claves, alertas de presupuesto, cambiar el modelo de facturación, cambios visuales, mover de cuenta de facturación. Todas las integraciones de un proyecto comparten estado; Google recomienda un proyecto por integración.
5. **Precios:** *no cambian* ni hay SKU específicos del EEA.
6. **Facturación cambiada de no-EEA a EEA** → ya no se puede estar en estado sin modificar.

Implicaciones para SafeBite (**a verificar con la consola, no lo sé desde aquí**):
- ¿Dirección de la cuenta de facturación en el EEA? ¿Fecha de creación del proyecto? ¿Se aceptaron las EEA ToS al habilitar la API nueva o la Edge Function proxy?
- Si el proyecto es EEA y nuevo/modificado: el modelo actual (Places API New → reseñas/fotos en tarjetas junto a un mapa de Google) **no cumpliría los Permitted Uses**. Reconvertir a UI Kit tendría un efecto de diseño importante: **el contenido se dibuja en componentes de Google**, por lo que **no podríamos leer el texto de las reseñas para el análisis de gluten propio** (si el UI Kit expone o no esos datos de forma programática **no se ha podido verificar**, y usar `fetchFields` volvería a ser Places API).
- **No se recomienda** cambiar la dirección de facturación solo para esquivar los términos: el contrato lo define la dirección de facturación real de quien contrata.
- Alternativas honestas si es EEA: (i) aclararlo con Google Maps Platform Support / ventas (existe canal «Contact sales» y soporte para dudas sobre EEA ToS), (ii) mantener el estado «sin modificar» si realmente aplica y no se modifica materialmente (cuidado: las fases 2–3 añadieron máscaras, acciones y campos nuevos → podrían contar como modificación), (iii) UI Kit para la capa de visualización y la verificación propia como núcleo analítico.

## 9. Límites de consumo propuestos (gratis / premium), sin restringir información crítica

**Principio:** *la seguridad alimentaria nunca se vende.* Siempre gratis e ilimitado (no cuesta Google): resultados de la base propia SafeBite, nivel de verificación, evidencias, avisos de contaminación cruzada/incidentes, caducidad de la verificación, enlace «Ver en Google Maps», mapa y autocompletar básico. Si se agota la cuota, **no se oculta nada crítico**: se avisa y se muestra lo verificado.

| Concepto | Gratis | Premium |
|---|---|---|
| Búsquedas de descubrimiento en vivo (reseñas de Google) | **3/mes** (hasta 1 por día) | **60/mes** (≤5/día) |
| «Buscar más» | 1 por búsqueda | hasta 3 |
| Miniaturas por búsqueda (`PHOTO_LIMIT`) | 4 | 8 |
| «Qué dice Google» | del local ya buscado (0 coste extra); 5/día en frío | 30/día |
| Autocompletar / por nombre | normal (mín. 3 car.) | normal |
| Alertas de caducidad, favoritos, listas | sí | sí + extras de comodidad |

Ya existen los controles técnicos (`api_limits`, rate limits por actor, cuotas atómicas, panel, cuotas de Google); estos límites serían **valores de configuración**, no arquitectura nueva (pendiente de decidir y de una fase de implementación aparte). El coste de un usuario gratuito con 3 búsquedas/mes (a escala, optimizado): **~0,22 USD/mes**; con 1 búsqueda: ~0,10; sin búsquedas en vivo: ~0,05 (modelo §3, supuestos propios).

## 10. Rentabilidad (hipótesis; no es una previsión)

Supuestos: gratuitos con el límite de §9 (3 búsquedas/mes); premium con perfil «premium» (12 búsquedas, 30 % buscar más, 6 fotos, 30 autocompletar…, ~1,3 USD/mes de coste marginal); optimizaciones de §5–§7 aplicadas; **15 % de comisión** de tienda/pasarela **supuesta** (no verificada; las apps móviles pueden ser 30 % y los impuestos no están incluidos); 1 EUR ≈ 1 USD; Supabase y otros costes **excluidos**. Cifras = ingreso neto − coste Google, USD/mes.

| Usuarios | Conversión | Coste Google | 2,99 €/mes | 4,99 €/mes | 7,99 €/mes |
|---|---|---|---|---|---|
| 1.000 | 2 % | 146 | −95 | −61 | −10 |
| 1.000 | 5 % | 174 | −46 | +39 | +166 |
| 1.000 | 8 % | 201 | +2 | +138 | +342 |
| 10.000 | 2 % | 2.468 | −1.959 | −1.619 | −1.109 |
| 10.000 | 5 % | 2.836 | −1.565 | −715 | +560 |
| 10.000 | 8 % | 3.204 | −1.171 | +189 | +2.229 |
| 50.000 | 5 % | 14.469 | −8.116 | −3.866 | +2.509 |
| 50.000 | 8 % | 16.014 | −5.848 | +952 | +11.152 |

**Conversión mínima de equilibrio** (mismos supuestos): a 10.000 usuarios, ≈ 17 % a 2,99 €, **≈ 7,4 % a 4,99 €**, ≈ 4 % a 7,99 €. Para apps de nicho con un problema de salud, 2–5 % de conversión es un rango plausible, **pero es una hipótesis que debe medirse**: con 2 % el modelo solo se sostiene con precio alto o menos coste por usuario gratuito.

Palancas para mejorar el margen sin tocar la esencia: (1) bajar a 1–2 búsquedas gratuitas/mes (coste gratuito 0,10–0,16); (2) planes anuales y precio ≥ 4,99–7,99 €; (3) ingresos no ligados al consumo (afiliación a locales, sellos de verificación SafeBite pagados por restaurantes —sin alterar la verificación independiente—, patrocinio de organizaciones celíacas); (4) negociar con Google a volumen alto; (5) priorizar contenido SafeBite verificado (coste ~0) en las zonas con más usuarios.

## 11. Configuración económica propuesta para la beta de 100 usuarios

- **Presupuesto esperado:** 0–4 USD/mes (perfil medio) y como máximo ~125 USD si todos fueran intensivos; todo dentro de topes gratuitos salvo fotos y Text Search E+A del perfil alto.
- **Cuotas de Google Cloud (techo duro):** Text Search (New) 150 peticiones/día (≈ 4.500/mes, solo ~3.500 facturables), Place Details 300/día, Autocomplete 600/día, Place Photos 400/día (≈ 12.000/mes ≈ 80 USD de techo), Maps JS 1.000 cargas/día. Estos valores acotan el peor caso en **~120–130 USD/mes**; si se quiere un techo de ~25 USD, bajar Photos a 100/día y Text Search a 60/día durante la beta.
- **Alerta de presupuesto** (no detiene el gasto): 10/25/50 USD, además de las cuotas.
- **Aplicación:** `VITE_PHOTO_LIMIT=6`; `api_limits` globales diarios coherentes con las cuotas anteriores; límite por actor: 3 búsquedas en vivo/día; **sin límite de pago en la beta** (todos «premium» de cortesía con 60/mes) para medir el uso real.
- **Qué medir (2–4 semanas):** búsquedas, «buscar más», fotos y clics por usuario (p50/p90/p99), tasa de sesiones de autocompletar abandonadas, % de «Qué dice Google» sobre locales ya vistos, % de locales con `place_id` guardado.
- **Antes de la beta:** responder el §8 (EEA) con la consola de Google Cloud.
- **Sin suscripción de Google** en la beta (§4).
- **Mantener** sin cambios todos los controles ya implementados: proxy con *allowlist*, rate limits por minuto/día/global, cuotas atómicas, clave Google sin exponer, `no-store`, panel de consumo, cuotas Cloud.

## 12. Lo que no se ha podido verificar

- **Condiciones EEA aplicables a ESTE proyecto** (dirección de facturación, fecha de creación, aceptación de EEA ToS, si hay modificación material). Requiere acceso a la consola.
- Si el **Places UI Kit** devuelve datos de reseñas legibles por código y su estado de disponibilidad (la página consultada lo marca *Experimental (pre-GA)*).
- Los **precios reales de la cuenta** (descuentos negociados, «upcoming changes to discounts and credits») y el **coste en Supabase** (las páginas de precios no son accesibles desde el entorno).
- La lista de SKU de las suscripciones **no incluye Place Details Photos**: lo deducimos de la lista publicada, no de un contrato.
- Todos los **perfiles de uso y tasas de conversión** son hipótesis; las comisiones de tienda y los impuestos están supuestos.
- No se ha consultado `mapsplatform.google.com/pricing` (no accesible desde el entorno); se usó `developers.google.com/maps/billing-and-pricing/pricing`.

## 13. Siguientes pasos recomendados (a decidir por el responsable)

1. Resolver el §8 con la consola/soporte de Google (¿EEA? ¿estado «sin modificar»?). Condiciona todo lo demás.
2. Si procede, implementar en una fase aparte las mejoras de bajo riesgo: reutilizar reseñas de la búsqueda, `reviewSummary` en la máscara, persistir `place_id`, mín. 3 caracteres en autocompletar, un solo mapa por sesión.
3. Lanzar la beta de 100 usuarios con las cuotas de §11 y medir.
4. Con datos reales, fijar límites gratuitos/premium y precio.
