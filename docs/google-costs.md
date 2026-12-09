# Estudio de costes de Google Maps Platform en SafeBite

> **Qué es y qué no es.** Estimación calculada con la lista de precios pública de Google y con **supuestos de uso míos** (no hay datos reales de tráfico). No es tu factura. Los precios son los de la **lista global en USD** (la India tiene otra; una cuenta de facturación en el EEE tiene además otros términos de servicio). Si Google cambia un precio, se cambia **solo** en `src/costs.ts` y esta tabla se regenera con las pruebas (`src/costs.test.ts`).

## 1. Fuentes oficiales (consultadas el 2026-12-09)
| Qué | Fuente | Fecha de la página |
|---|---|---|
| Precios por SKU, topes gratuitos y tramos | <https://developers.google.com/maps/billing-and-pricing/pricing> | 2026-11-19 UTC |
| Qué campo pertenece a qué SKU (Text Search / Details) | <https://developers.google.com/maps/documentation/places/web-service/data-fields> | 2026-11-19 UTC |
| Cómo se factura (máscara de campos, sesiones de Autocomplete) | <https://developers.google.com/maps/documentation/places/web-service/usage-and-billing> | 2026-11-19 UTC |
| Fotos (Place Photos New) | <https://developers.google.com/maps/documentation/places/web-service/place-photos> | 2026-11-19 UTC |
| Políticas, caché, atribución | <https://developers.google.com/maps/documentation/places/web-service/policies> | 2026-11-19 UTC |

Hechos que se desprenden de esas páginas y que condicionan el diseño:
1. **No hay un crédito mensual general.** Cada SKU tiene su propio *tope de uso gratuito* mensual (p. ej. 10.000 Autocomplete, 5.000 Text Search Pro, 1.000 Text Search Enterprise / Enterprise + Atmosphere, 1.000 fotos). Lo que se gasta de uno no consume el de otro. La propia página avisa de «cambios próximos en descuentos y créditos»: revísala antes de decidir.
2. **Facturación graduada** por tramos de volumen mensual (tope gratuito → hasta 100.000 → 100.001-500.000 → …). Google suma el uso de todos los proyectos de la misma cuenta de facturación. El ejemplo oficial (200.000 Autocomplete = 481,70 USD) está reproducido en las pruebas.
3. **Se factura el SKU más alto de la máscara de campos.** Pedir `reviews` convierte toda la petición en *Enterprise + Atmosphere*; pedir `rating` o `userRatingCount`, en *Enterprise*; con solo `id/displayName/location/formattedAddress/photos/googleMapsUri/types` es *Pro*.
4. **Los nombres de foto son gratis** (`photos` en Place Details es «Essentials (IDs Only)», ilimitado y a 0 USD); **lo que cuesta es descargar la imagen** (SKU «Place Details Photos»).
5. **Autocomplete con token de sesión**: las peticiones de la sesión no se cobran aparte si la sesión termina en un Place Details (el Details sí se cobra). Si la persona abandona sin elegir, se cobran como peticiones sueltas. Como el servidor no puede saber si la sesión se completará, **el estimador cuenta todas las peticiones como si se cobraran (cota superior)**.
6. **Los presupuestos y alertas de Google Cloud avisan, no detienen la facturación.** Lo único que corta el gasto son las **cuotas de API** (se pueden fijar por día/minuto) y, en SafeBite, los **límites internos** del servidor (esta fase).
7. **Condiciones de almacenamiento**: no se puede pre-descargar, cachear ni guardar contenido de Places salvo el `place_id` (sin límite) y latitud/longitud (hasta 30 días). Hay que mostrar atribución (autores de reseñas y fotos) y, si se muestra sin mapa de Google, el logotipo de Google. **SafeBite guarda solo el `place_id`; el resto solo vive en la memoria de la pestaña (≤ 15–20 min).**

## 2. Qué cuesta cada función (código actual, tras esta fase)
| Función | Petición | SKU (máscara) | USD / 1.000 (1.er tramo) | Tope gratis / mes |
|---|---|---|---|---|
| Descubrir sitios por reseñas (por petición; hasta 20 sitios) | Text Search, máscara con `reviews` | Text Search **Enterprise + Atmosphere** | 40,00 | 1.000 |
| Buscar por nombre (Enter) | Text Search sin rating/reseñas | Text Search **Pro** | 32,00 | 5.000 |
| Localizar el `place_id` de un local que aún no lo tiene (1 vez; luego se guarda) | Text Search `id,location,displayName,formattedAddress` | Text Search **Pro** | 32,00 | 5.000 |
| Autocompletar al escribir | Autocomplete | Autocomplete Requests | 2,83 | 10.000 |
| Datos del sitio elegido / clic en el mapa | Place Details `id,displayName,formattedAddress,location,googleMapsUri,primaryType,types,photos` | Details **Pro** | 17,00 | 5.000 |
| Nombres de foto de un local conocido | Place Details `photos` | Details Essentials (**IDs Only**) | 0 | ilimitado |
| «Qué dice Google» (botón) | Place Details con `reviews`, `reviewSummary`, `rating` | Details **Enterprise + Atmosphere** | 25,00 | 1.000 |
| Imagen de una miniatura | Place Photo (`skipHttpRedirect`) | **Place Details Photos** | 7,00 | 1.000 |
| Carga del mapa de Google (navegador, clave pública) | Maps JavaScript API | Dynamic Maps | 7,00 | 10.000 |

## 3. Peticiones por acción: antes y después
| Acción | Antes (fase 2) | Ahora | Cómo |
|---|---|---|---|
| Una búsqueda en una zona | **hasta 9** Text Search Enterprise + Atmosphere (3 consultas × 3 páginas) = 0,36 USD sin tope gratuito | **1** (0,04 USD); «Buscar más» añade ≤ 2 por pulsación, ≤ 6 en total y solo si Google ofrece más páginas | descubrimiento progresivo (`DISCOVER_STEPS`) |
| Repetir/mover un poco la misma zona | otra búsqueda completa (la clave de caché incluía el nº de locales conocidos) | **0** (caché en memoria 15 min por zona de ~1 km, sin repetir ni en vuelo) | `areas` + deduplicación de peticiones en vuelo |
| Foto de un local de SafeBite | localizar (Pro) + detalle de fotos + imagen, hasta 40 locales por búsqueda | si ya tiene `place_id`: solo nombres de foto (gratis) + 1 imagen **solo si la miniatura se ve**; máximo configurable (`VITE_PHOTO_LIMIT`, 8 por defecto) | `Thumb` con `IntersectionObserver`, `photoSpent` |
| Foto de un candidato de Google | 1 imagen por cada candidato mostrado (sin tope) | solo las primeras `PHOTO_LIMIT` y solo si se ven | recorte en `build()` |
| Buscar por nombre / elegir sugerencia | Search con rating (Enterprise) / Details con rating (Enterprise) | Search **Pro** / Details **Pro**; la misma entrada o sitio no se repite en la sesión | máscaras mínimas; `acCache`, `placeCache` |
| Autocompletar | mín. 3 letras, 300 ms | mín. 3 letras (también en el servidor), 300 ms, mismo texto/sesión no repite | |
| Ver reseñas | 1 Details Enterprise + Atmosphere por botón | igual (no se pre-carga); se reutiliza 15 min en la sesión | |

## 4. Escenarios mensuales
**Supuestos (todos míos, editables en `src/costs.ts`: `BEFORE` y `AFTER`).** Por usuario activo al mes: 4 búsquedas en zonas distintas; 2 búsquedas por nombre; 12 peticiones de autocompletar; 2 clics en sitios del mapa; 6 cargas del mapa de Google; el 50 % de las búsquedas acaban en un «Qué dice Google». *Antes*: 9 peticiones de descubrimiento por búsqueda, 30 imágenes por búsqueda, 20 localizaciones de `place_id` por usuario. *Después*: 1,5 peticiones por búsqueda (1 + «buscar más» en el 25 % de los casos con 2 más), 6 imágenes por búsqueda, 4 localizaciones por usuario. Las cifras de «antes» son una reconstrucción del comportamiento del código anterior, no una medición.

| Usuarios activos / mes | Antes (USD) | Después (USD) | Ahorro |
|---:|---:|---:|---:|
| 100 | 181 | **9,80** | 95 % |
| 1.000 | 2.771 | **424** | 85 % |
| 10.000 | 25.503 | **6.977** | 73 % |
| 100.000 | 129.376 | **55.256** | 57 % |

Desglose «después» (USD/mes; eventos entre paréntesis):

| SKU | 100 | 1.000 | 10.000 | 100.000 |
|---|---:|---:|---:|---:|
| Text Search Enterprise + Atmosphere (descubrimiento) | 0 (600) | 200 (6.000) | 2.360 (60.000) | 19.160 (600.000) |
| Place Details Photos (imágenes) | 9,80 (2.400) | 161 (24.000) | 1.477 (240.000) | 7.973 (2.400.000) |
| Details Enterprise + Atmosphere (reseñas por botón) | 0 (200) | 25 (2.000) | 475 (20.000) | 4.475 (200.000) |
| Text Search Pro (nombre y localizar) | 0 (600) | 32 (6.000) | 1.760 (60.000) | 15.200 (600.000) |
| Autocomplete (cota superior) | 0 (1.200) | 5,66 (12.000) | 300 (120.000) | 2.183 (1.200.000) |
| Details Pro (clics en el mapa) | 0 (200) | 0 (2.000) | 255 (20.000) | 2.975 (200.000) |
| Dynamic Maps (navegador) | 0 (600) | 0 (6.000) | 350 (60.000) | 3.290 (600.000) |

**Fijo frente a variable**
- *Variable (Google):* todo lo anterior; crece con el uso y es lo que controlan los límites internos y las cuotas.
- *Fijo / por plan (no verificado en esta sesión):* el plan de Supabase (base de datos, autenticación y Edge Functions con sus propios límites de invocaciones), el dominio y GitHub Pages. No he consultado la página de precios de Supabase porque la red de esta sesión no la permitía: **compruébala** antes de dimensionar. Las invocaciones de la Edge Function crecen linealmente con las peticiones de Google de la tabla.
- *Coste de oportunidad:* los datos de Google **no se pueden guardar** para no pagar dos veces; la única palanca legítima es pedir menos y pedir lo más barato.

**Lectura honesta.** Hasta unos cientos de usuarios activos, lo único que sale del tope gratuito son las imágenes (y solo por 1.400 imágenes). A partir de ~1.000 usuarios el coste es de cientos de dólares al mes y a 10.000 es de miles: **sin una fuente de ingresos o una reducción adicional (p. ej. `VITE_PHOTO_LIMIT=0`, quitar las reseñas del descubrimiento) no es sostenible**. No he avanzado a monetización, como pediste.

## 5. Qué se puede ahorrar aún (no implementado)
- Pasar el descubrimiento de *Enterprise + Atmosphere* (40) a *Enterprise* (35, sin reseñas) o *Pro* (32) ahorra 12-20 % por petición, pero **elimina el descubrimiento basado en reseñas**, que quieres conservar. Es la palanca más grande si hiciera falta.
- Fotos: el tamaño no cambia el precio por imagen; solo el número.
- Si el volumen real fuera alto, hablar con Google por descuentos por volumen o suscripciones (la lista los menciona).

## 6. Región y condiciones de facturación
- Lista usada: **global, USD**. India tiene otra lista.
- Si la cuenta de facturación está en el **EEE**, los Términos de Servicio y funcionalidades pueden diferir (Google tiene condiciones específicas del EEE desde el 8 de julio de 2025). **Confirma qué te aplica antes de aceptar términos.** No he podido comprobar tu cuenta.
- Impuestos, descuentos, divisas y redondeos de la factura real no están modelados.
