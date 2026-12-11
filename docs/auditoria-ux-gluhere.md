# Auditoría de experiencia de usuario · GluHere (gluhere.com)

Fecha: 11 de diciembre de 2026 · Versión auditada: la publicada en `main` (commit `85f7088` y posteriores sin cambios de app).
Estado: **solo diagnóstico y plan. No se ha modificado código ni la integración con Google. Espera aprobación.**

---

## 1. Resumen ejecutivo

GluHere tiene una identidad visual fuerte y un rendimiento de carga muy bueno. Hoy, sin embargo, **un celíaco que entra por primera vez no consigue completar con éxito el recorrido principal** (encontrar un sitio cercano y entender si es seguro) sin ayuda. Los problemas no están en el diseño Mezcla, sino en el flujo, los mensajes y la jerarquía de la información.

**Los 6 hallazgos que más abandono provocarían (todos verificados en la web publicada):**

| # | Hallazgo | Dónde |
|---|----------|-------|
| 1 | **En móvil, la primera pantalla ya no es la portada.** Desde que la base de datos devuelve un local, la portada (logo, lema, buscador, «Cerca de mí») se oculta y lo primero que se ve es la ficha a pantalla completa de un restaurante desconocido (La Cosa Nostra, a 88 km para casi todo el mundo), sin logo, sin lema y sin ninguna acción. | Móvil |
| 2 | **El buscador no hace nada útil.** Pone «restaurante o ciudad y pulsa Enter», pero Enter solo funciona con Google (apagado en producción): escribir «Madrid» + Enter no da ninguna respuesta. | Ambos |
| 3 | **Tras «Cerca de mí», en escritorio la pantalla no cambia.** Se cargan 190 sitios, pero el usuario sigue viendo la portada; los resultados están debajo del pliegue y solo hay una línea pequeña de estado. En móvil salta al mapa sin ningún aviso de carga. | Escritorio / móvil |
| 4 | **El primer resultado no es el más cercano.** Los locales de la base de datos se anteponen a los de OpenStreetMap sin ordenar por distancia: a un usuario de Barcelona le sale primero un sitio a 88 km. | Ambos |
| 5 | **Los errores no se ven.** Si se deniega la ubicación, el mensaje queda debajo del pliegue / tapado por la barra inferior y no se anuncia a lectores de pantalla. | Ambos |
| 6 | **Los niveles de seguridad no se entienden.** Se ve «Sin verificar · Protocolo declarado» y «L2 ▬▬▭» sin leyenda en ningún sitio; las descripciones de cada nivel existen en los 4 idiomas pero **no se muestran en ninguna pantalla**. Los 190 resultados dicen «Sin verificar», lo que contradice la promesa «con la tranquilidad de saber qué hay detrás». | Ambos |

**Lo que está bien (y no hay que tocar):** carga rápida, accesibilidad automática limpia, identidad Mezcla, lenguaje honesto con el riesgo, 4 idiomas, filtros con contadores, ficha con «Cómo llegar», favoritos locales, ausencia de muro de registro.

**Veredicto:** con las mejoras de las fases 0 y 1 (estimadas en 2-3 semanas) el recorrido principal queda intuitivo. Las fases 2 y 3 lo llevan a nivel comercial.

---

## 2. Alcance y método (y sus límites)

- Web real `https://gluhere.com`, navegador automatizado (Chromium/Playwright) en **móvil** (390×844, táctil, ×2) y **escritorio** (1440×900), idioma español, con ubicación simulada en Barcelona y también con ubicación denegada.
- Recorridos probados: primera visita · búsqueda de texto · «Cerca de mí» (con y sin permiso) · ciudades · lista · mapa · ficha · filtros · perfil · inicio de sesión · proponer sin cuenta · navegación con teclado.
- Medición: tiempos de carga, tamaño de recursos, layout shift, y axe-core (WCAG 2.0/2.1 A y AA).
- Revisión de código (`src/App.tsx`, `ui.tsx`, `index.css`, `osm.ts`, `i18n.ts`…) para confirmar las causas.
- Capturas de apoyo en `docs/auditoria-ux/`.

**Límites que conviene conocer (para no sobreinterpretar):**
1. **Google está apagado en producción** (no hay clave de mapas ni proxy de Places). Lo auditado es la versión con OpenStreetMap. No se ha evaluado ninguna pantalla de Google, y este plan **no toca** esa integración.
2. En mi entorno no se cargan las teselas del mapa (red restringida): el fondo del mapa sale gris en las capturas. Esto **no es un fallo de la app**; sí se evalúan los marcadores y los controles.
3. Medido desde un centro de datos, no desde un móvil real con 4G. Las cifras de carga son orientativas.
4. Axe detecta solo una parte de los problemas de accesibilidad. No se ha probado con VoiceOver/TalkBack ni con personas celíacas reales. **Recomendación:** hacer 5-6 pruebas con personas celíacas antes del lanzamiento.

---

## 3. Hallazgos por área

Severidad: 🔴 crítica (bloquea o confunde el flujo principal) · 🟠 alta · 🟡 media · 🟢 bien.

### 3.1 Primera impresión de la página de inicio
- 🟢 **Escritorio:** muy buena. Lema grande, foto en arco, buscador, filtros, «Cerca de mí» y ciudades visibles de un vistazo (`d-1-home.jpg`).
- 🔴 **Móvil:** la portada solo aparece si no hay ningún sitio cargado (`.explore:not(.empty) .cover { display: none }`, `src/index.css:396`). Con el local de la base de datos presente, la primera pantalla es una ficha azul con una «R» enorme y una banda vacía debajo (`m-1-home.jpg`). Sin lema, sin buscador, sin «Cerca de mí». Antes de aplicar las migraciones esto no se veía, porque la base de datos no devolvía nada.
- 🟠 La foto de la portada no se muestra en móvil, pero **se descarga igualmente** (273 KB).
- 🟡 La portada no explica en una frase qué hace GluHere distinto («lo declarado / lo que dicen las reseñas / lo verificado»): los 3 textos de valor (`hero.v1t…v3d`) están traducidos pero no se usan en ninguna pantalla.

### 3.2 Facilidad para buscar restaurantes
- 🔴 El campo dice «Escribe un restaurante o ciudad y pulsa Enter…», pero sin Google `searchName` retorna sin hacer nada (`App.tsx`: `if (!q || !googleEnabled) return`). Escribir «Madrid» solo filtra en silencio la lista ya cargada y deja «Sin resultados con estos filtros» fuera de pantalla (`m-2-search-madrid.jpg`).
- 🟠 Solo hay 8 ciudades fijas (incluye Nueva York) como alternativa. No hay forma de buscar un barrio, un pueblo o una dirección.
- 🟡 Pulsar Enter como único modo de enviar es poco intuitivo en móvil; no hay botón de buscar ni teclado con «Buscar».

### 3.3 Geolocalización
- 🟢 «Cerca de mí» es muy visible (botón principal en verde) y funciona; busca en 3 km y amplía a 10 y 30 si no hay nada.
- 🔴 Si se deniega o falla, el mensaje («No pude obtener tu ubicación…») aparece en la línea de estado, que queda **bajo el pliegue y tapada por la barra inferior** (`m-3-geo-denied.jpg` es idéntica a la de antes de pulsar). La persona cree que el botón no funciona.
- 🟠 Sin explicación previa de por qué se pide la ubicación ni qué hacer si se bloquea (cómo reactivar el permiso). No se ofrece alternativa inmediata («Elige una ciudad»).
- 🟡 Tras buscar, el radio es 3 km sin que el usuario lo vea ni pueda cambiarlo; no hay «ampliar búsqueda» manual.

### 3.4 Navegación entre mapa y lista
- 🔴 **Escritorio:** tras buscar, la vista sigue en «Explorar» con la portada; los 190 resultados quedan debajo (`d-6-list.jpg`, `d-7-feed.jpg`). Hay que saber que hay que hacer scroll o pulsar «Mapa».
- 🟠 **Móvil:** la búsqueda salta automáticamente al mapa (sin indicador de carga visible) y la lista exige volver con «Lista». La lista es **un restaurante por pantalla** (190 pantallas), lo que impide comparar (`m-7-feed.jpg`).
- 🟠 **Mapa móvil:** decenas de píldoras con distancia se solapan sin agrupar (`m-4-near-bcn.jpg`), tapan el buscador y los filtros, y no indican ni nombre ni nivel de seguridad (solo distancia y color).
- 🟡 Escritorio (vista mapa): el panel de la ficha (560 px) tapa parte del conmutador «Explorar / Mapa» (se lee «rar») (`d-8-detail.jpg`).
- 🟡 No hay URLs: no se puede compartir una búsqueda ni un local, y el botón «atrás» del navegador **saca al usuario de la web** en vez de cerrar la ficha.

### 3.5 Utilidad y claridad de los filtros
- 🟢 Patrón correcto: hoja de filtros con contadores y botón «Ver 21 sitios»; chips rápidos en portada.
- 🟠 **Vocabulario inconsistente:** el chip dice «Protocolo+» y «100% sin gluten»; la hoja dice «Opciones+», «Protocolo+», «100% declarado»; las fichas dicen «Protocolo declarado» y «100% sin gluten declarado». «Protocolo+» incluye también el 100% (22 = 21 + 1) sin decirlo.
- 🟠 **Dos ejes distintos mezclados** («Clasificación» y «Fiabilidad de la información») con jerga: «Declarados», «Por reseñas», «Sin información». Un celíaco no sabe qué es «fiabilidad».
- 🟡 Con Google apagado, «Por reseñas (0)» y «Sin información (0)» son opciones muertas, y «Verificados (0)» devuelve una lista vacía sin explicación (`m-10-filters.jpg`).

### 3.6 Información de las fichas
- 🟠 **Falta lo básico:** dirección completa, teléfono, web, horario, qué platos o garantías declara exactamente, fecha de la información. Solo hay nombre, nivel, una nota y la fuente (`d-9`/`m-8-detail.jpg`).
- 🟠 En móvil, el 55 % de la primera pantalla de la ficha es un arco vacío con la inicial; la información útil queda debajo.
- 🟡 La ficha repite **dos avisos casi idénticos** («Es información documentada, no una garantía…» y «Confirma con el local…»), que además salen en la portada y en la lista; y son de los textos más pequeños de la interfaz.
- 🟡 «Cómo llegar» usa el icono de «localizar», no el de navegación.
- 🟡 «Informar de un problema» solo existe para locales de la base de datos (`id` con prefijo `cloud-`); **un local de OpenStreetMap no se puede denunciar**, justo los 189 que más se ven.
- 🟢 El tono honesto («Es información documentada, no una garantía») es correcto y diferencial.

### 3.7 Interpretación de los niveles de seguridad
- 🔴 No hay leyenda ni «¿Qué significa?» en ninguna parte. Las definiciones (`level.N.desc`) existen en los 4 idiomas pero no se usan en la interfaz.
- 🟠 «L2 ▬▬▭» y «Protocolo declarado» compiten; el medidor de 3 barras sugiere una escala de seguridad que el lenguaje legal evita prometer.
- 🟠 Jerarquía invertida: en cada tarjeta lo más visible es «Sin verificar» (círculo vacío + negrita) y lo secundario es el nivel declarado. Con 0 verificados, la pantalla repite «Sin verificar» 190 veces: se lee como «nadie ha comprobado nada».
- 🟠 Riesgo de lectura: «Burger King · Opciones sin gluten» y «Honest Greens · 100 % sin gluten declarado» están en el mismo formato; un celíaco necesita distinguir «hay platos sin gluten» de «cocina sin gluten» de un vistazo y con color + texto.

### 3.8 Velocidad de carga
Medido en producción (datacenter, sin throttling):

| Métrica | Móvil | Escritorio |
|---|---|---|
| Primer pintado (FCP) | 0,40 s | 0,36 s |
| Contenido principal (LCP) | 0,70 s | 1,02 s |
| Cambio de diseño (CLS) | 0 | **0,152** (mejorable; umbral «bueno» 0,1) |
| JS (comprimido) | 160 KB (527 KB sin comprimir) | igual |
| CSS (comprimido) | 15 KB | igual |
| Imagen portada | 273 KB (se descarga también en móvil) | 273 KB |
| Peticiones al cargar | 11 | 11 |

- 🟢 Muy buena base. Resultados de «Cerca de mí» casi instantáneos (datos descargados en el despliegue).
- 🟡 **Renderizado de resultados:** con 190 sitios se pintan **190 tarjetas de lista + 190 diapositivas + 190 tarjetas del carrusel** a la vez (~570 elementos). En móviles modestos puede notarse; conviene virtualizar o paginar.
- 🟡 La caché de GitHub Pages es corta (`max-age=600`); los archivos tienen hash, por lo que se puede ampliar si se cambia de hosting/CDN.
- 🟡 Sin esqueletos de carga ni indicador de progreso.

### 3.9 Accesibilidad
- 🟢 **axe-core (WCAG 2.1 A/AA): 0 violaciones** en lista, ficha, filtros, perfil e inicio de sesión, en móvil y escritorio, salvo 1 en escritorio con el enlace de «Leaflet» de la atribución del mapa (`link-in-text-block`, severidad «serious», 1 elemento).
- 🟢 Estructura correcta: un `h1`, `main`, `nav`, diálogos nativos, `lang` que sigue al idioma, `prefers-reduced-motion`.
- 🟠 **Estados no anunciados:** la línea de estado (resultados, errores de ubicación, «sin resultados») no es `aria-live`; un lector de pantalla no se entera de nada tras pulsar «Cerca de mí».
- 🟠 **Foco de teclado:** se usa el contorno por defecto del navegador (1 px, negro), difícil de ver sobre las tarjetas azul y verde oscuro. Solo los campos de formulario tienen un foco propio claro.
- 🟡 **Textos pequeños en lo más importante:** avisos y etiquetas «ESTADO / NIVEL» ~10-12 px; el aviso de seguridad es de los más pequeños.
- 🟡 Objetivos táctiles: «Lista/Mapa» miden 40 px de alto (recomendado ≥ 44 px).
- 🟡 La barra inferior flotante tapa el final de la portada y de los mensajes en móvil (falta margen inferior).
- 🟡 El contraste de las tarjetas del carrusel (fondo semitransparente sobre el mapa) no está garantizado; hay que medirlo con el mapa real.

### 3.10 Registro e inicio de sesión
- 🟢 No hay muro: se explora sin cuenta; el registro solo se pide para proponer o informar. Enlace por correo («sin contraseñas»), pensado para mínima fricción.
- 🟠 El botón «Continuar con Google» **aparece con retraso** (se consulta qué proveedores hay al abrir el diálogo), así que el diálogo cambia de tamaño al cabo de un instante (`d-14-login.jpg` frente a la versión completa).
- 🟡 El diálogo no explica el beneficio («guarda favoritos, propón locales, avisa de problemas») ni dice «revisa el spam», cuánto tarda, ni permite reenviar.
- 🟡 **Riesgo comercial:** el envío de correos de Supabase por defecto está limitado y no está pensado para producción. Hay que configurar un SMTP propio antes del lanzamiento (a verificar en el panel).
- 🟠 **Proponer un local** es un formulario de 9 campos con latitud y longitud numéricas y un selector de nivel sin explicación: una persona celíaca no debería escribir coordenadas.
- 🟡 Los favoritos solo viven en el dispositivo (se dice, pero al cambiar de móvil se pierden).

### 3.11 Estados de carga, errores y ausencia de resultados
- 🔴 En móvil, durante la búsqueda el estado está oculto (la vista «Mapa» no muestra la línea de estado): solo se deshabilita «Buscar en esta zona».
- 🟠 Mensaje de **sin resultados**: «OpenStreetMap no tiene ningún local sin gluten marcado en 30 km. Es falta de datos, no un error: puedes proponer uno con «+ Proponer»». Mezcla jerga técnica y no ofrece una salida clara (ver otra ciudad, ampliar radio, avisarme, proponer).
- 🟠 Errores de red con detalle técnico visible («Error al consultar OpenStreetMap: {detalle}») y listas de servidores.
- 🟡 «Resultados: 189 en 3 km (datos de OpenStreetMap).Copiar lista (190)»: cifras que no cuadran (189 vs 190), sin espacio, y con jerga. «Copiar lista» (formato para hoja de cálculo) ocupa un lugar prominente y es una función de uso interno, no de consumidor.
- 🟡 «Favoritos» vacíos: texto correcto, pero sin acción sugerida.

### 3.12 Motivos por los que un usuario abandonaría
1. **Móvil: ve un restaurante desconocido y nada más** (sin saber qué es GluHere ni qué hacer).
2. **Escribe una ciudad y no pasa nada.**
3. **Pulsa «Cerca de mí» en escritorio y «no cambia nada».**
4. **Le sale primero un sitio a 88 km.**
5. **Deniega la ubicación y nadie se lo dice de forma visible.**
6. **Todo dice «Sin verificar»**: la promesa de confianza choca con lo que ve; no sabe cuál elegir.
7. **No entiende la diferencia entre «Opciones», «Protocolo» y «100 %»**, ni qué es «L2».
8. **La ficha no tiene teléfono, web ni horario** para confirmar con el local (justo lo que el propio aviso le pide hacer).
9. **Mapa ilegible** en zonas densas (decenas de píldoras superpuestas).
10. **Su ciudad no tiene resultados** y no hay una salida útil.

---

## 4. Mejoras priorizadas (impacto × complejidad)

Impacto: ★ bajo … ★★★★★ muy alto. Complejidad: **S** (≤ 1 día) · **M** (2-4 días) · **L** (1-2 semanas). Las estimaciones son de trabajo de desarrollo y revisión, orientativas.

| ID | Mejora | Resuelve | Impacto | Compl. | Fase |
|----|--------|----------|---------|--------|------|
| P0-1 | **Portada móvil siempre al abrir** (hasta que haya una búsqueda del usuario) | 3.1, 3.12-1 | ★★★★★ | S | 0 |
| P0-2 | **Llevar a los resultados** tras «Cerca de mí»/ciudad en escritorio (vista panel + mapa) y dar feedback de carga visible en móvil | 3.4, 3.12-3 | ★★★★★ | S-M | 0 |
| P0-3 | **Ordenar por distancia** todos los orígenes (base de datos + OSM) | 3.12-4 | ★★★★★ | S | 0 |
| P0-4 | **Búsqueda de texto que funcione sin Google**: ciudad/barrio/dirección con geocodificación de OpenStreetMap (Nominatim) + filtro por nombre; placeholder y botón «Buscar» claros. Con Google activo se usa su camino actual | 3.2, 3.12-2 | ★★★★★ | M | 0 |
| P0-5 | **Mensajes visibles y accesibles**: aviso (banner/toast) con `aria-live` para ubicación denegada, sin resultados y errores, con acciones («Elegir ciudad», «Reintentar», «Ampliar a 10 km»); texto sin jerga ni detalles técnicos; margen bajo la barra inferior | 3.3, 3.9, 3.11 | ★★★★★ | M | 0 |
| P1-1 | **Leyenda de niveles en un toque** («¿Qué significa?») con las descripciones ya traducidas; mismos nombres en chips, filtros y fichas; sustituir «L2 ▬▬▭» por texto + icono | 3.7, 3.5 | ★★★★★ | M | 1 |
| P1-2 | **Reordenar la jerarquía de la tarjeta:** primero el nivel declarado (color + texto) y su fuente; «Sin verificar» como sello secundario (sin repetirlo 190 veces); «Verificado» solo para lo verificado | 3.7 | ★★★★ | M | 1 |
| P1-3 | **Filtros simplificados:** un eje principal «Tipo de cocina sin gluten» + interruptor «Solo verificados»; el resto en «Más filtros»; ocultar opciones a 0 mientras no existan datos | 3.5 | ★★★★ | M | 1 |
| P1-4 | **Ficha completa:** dirección, teléfono, web, horario, qué declara, fecha/fuente, «Llamar», «Compartir», icono de navegación; aviso único legible; «Informar de un problema» también para locales OSM | 3.6 | ★★★★★ | M-L | 1 |
| P1-5 | **Estados vacíos con salida:** «No hay locales aquí todavía» + ampliar radio / ciudad cercana / proponer / avisarme | 3.11 | ★★★★ | S-M | 1 |
| P1-6 | **Textos de seguridad legibles:** mínimo 14 px en avisos, no más pequeños que el cuerpo | 3.9 | ★★★ | S | 1 |
| P2-1 | **Lista compacta en móvil** (6-8 locales por pantalla) como vista por defecto + feed inmersivo opcional; **virtualizar/paginar** (hoy 3 × 190 elementos) | 3.4, 3.8 | ★★★★ | M-L | 2 |
| P2-2 | **Mapa legible:** agrupar marcadores (clustering), pin con color de nivel y nombre al tocar, marcadores por debajo de buscador/filtros | 3.4 | ★★★★ | M | 2 |
| P2-3 | **URLs compartibles y botón «atrás»**: local, búsqueda y ciudad en la dirección; «atrás» cierra la ficha | 3.4 | ★★★★ | M | 2 |
| P2-4 | **Rendimiento fino:** no descargar la foto en móvil, imágenes WebP/AVIF responsivas (~273 → ~60-90 KB), investigar CLS 0,152 en escritorio, esqueletos de carga | 3.8 | ★★★ | S-M | 2 |
| P2-5 | **Accesibilidad manual:** foco visible 2-3 px con contraste en tarjetas de color, objetivos ≥ 44 px, enlace de atribución subrayado, contraste real de tarjetas del mapa, prueba con VoiceOver/TalkBack | 3.9 | ★★★★ | M | 2 |
| P3-1 | **Inicio de sesión pulido:** mostrar Google sin retraso, explicar el beneficio, «revisa el spam / reenviar», SMTP propio | 3.10 | ★★★ | S-M | 3 |
| P3-2 | **Proponer un local guiado** (3 pasos, sin latitud/longitud: dirección → pin en el mapa; explicación por nivel) | 3.10 | ★★★★ | L | 3 |
| P3-3 | **Favoritos con cuenta** (sincronizados, opcional) | 3.10 | ★★ | M | 3 |
| P3-4 | **Infraestructura comercial:** proveedor de teselas y geocodificación con acuerdo de servicio (las teselas públicas de OSM y Nominatim no garantizan servicio y limitan el uso intensivo según sus políticas de uso; Overpass público solo como plan B), correo transaccional, monitorización de errores, pruebas E2E en CI | Riesgo | ★★★★★ | L | 3 |
| P3-5 | **Contenido semilla verificado** en las ciudades de lanzamiento y página «Cómo verificamos» (hoy 0 verificados) | 3.7, 3.12-6 | ★★★★★ | L (no es código) | 3 |
| P3-6 | **Privacidad:** canal de derechos solo por correo (hoy ofrece también una incidencia pública en el repositorio «SafeBite»); revisar cookies/consentimiento cuando se active Google; revisión jurídica externa | 3.9 | ★★★ | S | 3 |

Orden recomendado dentro de cada fase: de mayor impacto y menor complejidad a menor.

---

## 5. Plan de implementación

**Principios:** no se cambia el diseño Mezcla, ni la paleta, ni el logo, ni las tipografías; no se toca `google.ts` ni `GMap.tsx` ni las claves; cada fase se entrega en una rama, con tests, y **se publica solo con tu confirmación explícita**.

### Fase 0 · «Que funcione a la primera» (≈ 1 semana)
P0-1 → P0-3 → P0-2 → P0-5 → P0-4.
- **Cambios:** CSS/estado de la portada móvil; orden por distancia; navegación tras buscar; sistema único de avisos con `aria-live`; búsqueda de ciudad con Nominatim.
- **Criterios de aceptación:**
  - En móvil, la primera pantalla siempre muestra logo, lema, buscador y «Cerca de mí», haya o no datos.
  - «Cerca de mí» en escritorio muestra resultados sin hacer scroll.
  - El primer resultado es siempre el más cercano.
  - Denegar la ubicación muestra un aviso visible con salida («Elige una ciudad»).
  - Escribir «Madrid» y pulsar Buscar lleva al mapa de Madrid y lista resultados.
- **Pruebas:** tests unitarios (orden, geocodificación con mock) + los recorridos de esta auditoría convertidos en pruebas E2E con Playwright (móvil y escritorio) + `tsc`, `build`, 255 tests existentes.
- **Riesgos:** límites de Nominatim (1 petición/segundo, sin autocompletado, identificación obligatoria) → caché y antirrebote; se cambia a un proveedor de pago en P3-4 si crece el tráfico.

### Fase 1 · «Entender la seguridad de un vistazo» (≈ 1-2 semanas)
P1-1, P1-2, P1-3, P1-5, P1-6, P1-4.
- **Cambios:** leyenda de niveles, jerarquía de tarjeta, filtros, estados vacíos, ficha ampliada con datos de OpenStreetMap (`phone`, `website`, `opening_hours`, dirección, notas) — requiere ampliar la lectura de etiquetas en `osm.ts` y en los datos descargados en el despliegue.
- **Criterios:** una persona nueva identifica sin ayuda el significado de cada nivel (prueba con 5 personas, ≥ 4 aciertos); el mismo nombre para cada nivel en chip, filtro y ficha; la ficha de un local OSM con teléfono lo muestra con botón «Llamar».
- **Decisión de copy necesaria** (ver sección 6): nombres de niveles y redacción de «sin verificar».
- **Riesgo legal/de marca:** cualquier texto sobre seguridad debe mantener «no es una garantía».

### Fase 2 · «Navegar cómodo y rápido» (≈ 2-3 semanas)
P2-1, P2-2, P2-3, P2-4, P2-5.
- **Criterios:** 6-8 locales visibles por pantalla en móvil; mapa con clusters legible con 190 resultados; cada local tiene URL propia y «atrás» cierra la ficha; CLS < 0,1; sin descarga de la foto en móvil; foco visible y objetivos ≥ 44 px; 0 violaciones de axe; revisión con lector de pantalla.
- **Riesgo:** añadir una librería de clusters (peso) → medir bundle; mantener Leaflet/OSM hasta que llegue la respuesta de Google.

### Fase 3 · «Listo para el lanzamiento comercial» (≈ 3-5 semanas, en paralelo a datos)
P3-1 a P3-6.
- **Criterios:** correos de acceso fiables con SMTP propio; proponer un local sin escribir coordenadas; proveedor de mapas/geocodificación con acuerdo de servicio; monitorización de errores; contenido verificado en las ciudades de lanzamiento; política de privacidad revisada por un profesional.

### Métricas de éxito (a definir tras aprobación)
Porcentaje de visitas que llegan a una ficha; tiempo hasta el primer resultado; porcentaje de ubicaciones denegadas que continúan con una ciudad; porcentaje de búsquedas sin resultados; abandono en la primera pantalla; CLS/LCP. Con medición respetuosa con la privacidad (a decidir; puede requerir actualizar la política).

---

## 6. Decisiones que necesito de ti antes de empezar

1. **¿Qué fases apruebas?** Recomiendo 0 + 1 ya; 2 y 3 después de ver resultados.
2. **Nombres de los niveles y redacción de «Sin verificar».** Propuesta para validar: «Opciones sin gluten» · «Protocolo declarado» · «Cocina 100 % sin gluten (declarado)» · y un sello de «Verificado por GluHere» solo cuando lo sea; «Sin verificar» pasa a ser un aviso secundario («Declarado por OpenStreetMap, sin comprobar»).
3. **Vista por defecto en móvil:** lista compacta (recomendada para comparar) o feed inmersivo actual.
4. **Geocodificación sin Google:** Nominatim gratuito (válido para empezar, con límites) o un proveedor de pago desde el principio.
5. **Contenido semilla:** ¿qué ciudades de lanzamiento y quién verifica los primeros locales? Sin esto, el «0 verificados» seguirá siendo la primera impresión por mucho que mejore la interfaz.

---

## 7. Anexos

**Capturas** (`docs/auditoria-ux/`): `m-1-home` (primera pantalla móvil) · `m-2-search-madrid` · `m-3-geo-denied` · `m-4-near-bcn` (mapa denso) · `m-7-feed` · `m-8-detail` · `m-10-filters` · `d-1-home` · `d-6-list` (tras buscar, sin cambios) · `d-7-feed` · `d-8-detail` · `d-10-filters` · `d-14-login`.

**axe-core (WCAG 2.1 A/AA):** móvil 0 violaciones en 5 pantallas; escritorio 0 en la lista y 1 en las demás (enlace de la atribución de Leaflet, `link-in-text-block`).

**Teclado:** orden de tabulación lógico (Explorar → Mapa → Filtros → buscador → chips → «Cerca de mí»); foco por defecto del navegador (1 px) salvo en campos de formulario.

**Observaciones de datos:** 190 resultados en 3 km de Barcelona (189 de OpenStreetMap + 1 de la base de datos); 0 verificados; Protocolo+ 22; 100 % declarado 21; el mapa depende hoy de teselas y servicios públicos de OpenStreetMap.
