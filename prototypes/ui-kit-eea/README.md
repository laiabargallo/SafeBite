# Prototipo independiente · Google Places UI Kit para SafeBite (EEA)

Página estática de **pruebas**. No forma parte de la app, no comparte código ni claves con ella y no se publica (no está en `src/`, el despliegue a Pages no la incluye). Objetivo: comprobar con datos reales (cuando tú lo autorices) si el modelo «Google Maps + Places UI Kit + verificación SafeBite» mantiene la esencia, cumple las condiciones EEA y reduce costes. Resultados y tabla de funcionalidades: `docs/prototipo-ui-kit-resultados.md`.

## Captures (modo simulado: maqueta de la página, NO el aspecto real de los componentes de Google)
| Resultados + mapa | Ficha |
|---|---|
| ![Resultados](screenshots/mock-desktop-resultados.png) | ![Ficha](screenshots/mock-desktop-ficha.png) |

| Lista SafeBite (datos de prueba) | Diagnóstico |
|---|---|
| ![Lista](screenshots/mock-desktop-lista-safebite.png) | ![Diagnóstico](screenshots/mock-desktop-diagnostico.png) |

| Términos | Móvil |
|---|---|
| ![Términos](screenshots/mock-desktop-terminos.png) | ![Móvil](screenshots/mock-movil-mapa-y-resultados.png) |

## Qué incluye
- Google Maps (`gmp-map`) y buscador de ubicaciones (Basic Place Autocomplete, opcional) + atajos Tarragona / Reus / Barcelona.
- **Advanced Place Search** (texto, zona visible, 5/10/20 resultados), **Advanced Place List** (locales «verificados» de prueba por `place_id`) y **Advanced Place Details**.
- Fotos y reseñas dibujadas por los componentes oficiales; reseñas y fotos **filtradas** con el atributo `query` (8 términos pedidos).
- Marcadores de Google sincronizados con los resultados (lista → marcador resaltado; marcador → ficha).
- Tarjeta «DATO DE PRUEBA · SafeBite» (borde discontinuo, etiqueta negra) separada visualmente del contenido de Google.
- Panel de **Diagnóstico** (instanciaciones / actualizaciones / red / carga) con exportación CSV/JSON, **batería de 10 acciones** y **experimento de términos** (`searchReviewsCount`).
- Tema SafeBite aplicado **solo con propiedades CSS documentadas** (casilla «tema SafeBite»).
- **Modo simulado** (`?mock=1`) para probar el cableado sin Google: componentes de pega, datos sintéticos, marca roja «SIMULADO». No sirve para medir nada de Google.

## Ejecutar
```bash
cd prototypes/ui-kit-eea
python3 -m http.server 8080
# modo simulado (sin red, sin claves):   http://localhost:8080/index.html?mock=1
# modo real (necesita clave, ver abajo): http://localhost:8080/index.html
```
Pruebas: `npx vitest run prototypes` (lógica pura: contadores, presupuesto, matriz de términos, redacción de claves) y, con el servidor arriba, `node prototypes/ui-kit-eea/e2e-mock.mjs 8080` (cableado extremo a extremo en modo simulado; falla si alguna petición sale de `localhost`).

## Seguridad y control de gasto
- La clave se escribe en el campo de la página: **no se guarda** (ni localStorage ni cookies), **no se imprime** y las exportaciones la redactan. Nunca se versiona ninguna clave.
- **No hay peticiones a Google** hasta marcar «Autorizo…» y pulsar «Cargar Google Maps».
- **Presupuesto de riesgo** (por defecto 40): cada instanciación o cambio de petición cuenta 1; si no cabe, la acción se bloquea. Cada prueba guiada muestra su peor caso y pide confirmación. El experimento de términos completo necesita ≈ 46–61 (sube el tope a 80 antes de cargar; con 3 locales y sin combinaciones ≈ 28).
- Es una **red de seguridad del cliente**, no un tope de Google: el tope real son las cuotas de Cloud (abajo). **No se garantiza coste cero**: los 5.000 eventos/mes gratis del SKU «Places UI Kit (Advanced)» y los 10.000 de Dynamic Maps son topes por SKU y cuenta que pueden cambiar, y el cobro lo decide Google.

## Configurar Google Cloud (pasos exactos)
**Opción 1 · Maps Demo Key (sin facturación).** Documentación oficial: <https://developers.google.com/maps/documentation/javascript/demo-key>. Requiere cuenta personal de Google y país elegible. Incluye Maps JavaScript API y Places UI Kit con **100 peticiones/día por API**. **Limitación crítica documentada: «User-generated content, such as user-submitted photos and reviews, is not available through the Maps Demo Key»** → con ella solo se puede probar mapa, búsqueda, `places`, lista y el comportamiento de eventos, **no reseñas, fotos ni `searchReviewsCount`**, que es justo lo que queremos validar.

**Opción 2 · Clave propia de pruebas (necesaria para reseñas y fotos).**
1. Console → crea un proyecto **nuevo y separado** (p. ej. `safebite-uikit-test`), con la cuenta de facturación. Como la facturación es de España, Google pedirá aceptar las **EEA Terms of Service** (Project Owner/Editor; Console → Google Maps Platform → Support).
2. APIs & Services → Library → habilita **Maps JavaScript API** y **Places UI Kit** (nombre según la guía «Get started»; si la consola usa otro nombre, el de la guía manda). No hace falta Places API (New): según la documentación, las llamadas subyacentes del UI Kit no consumen cuota del proyecto.
3. Credentials → Create credentials → API key → **Application restrictions: Websites** con `http://localhost:8080/*` (añade `http://127.0.0.1:8080/*` si lo usas) → **API restrictions**: solo las dos APIs anteriores.
4. APIs & Services → **Quotas & System Limits** → filtra por «Places UI Kit» y «Maps JavaScript API». Documentado: UI Kit Query (Place Details/Search) y Autocomplete tienen **6.000 consultas/min por proyecto** por defecto; Maps JS 30.000 cargas/min y 300/min por IP. Si la consola permite límites **por día**, pon p. ej. **100/día** en los de UI Kit y **50/día** en cargas de mapa durante el experimento. (Regla oficial de «Manage costs»: límite diario = tope mensual gratuito ÷ 31; para 5.000 gratis → 161/día.) **Comprueba que la cuota existe y se puede editar: no he podido verificarlo sin acceder a tu consola.**
5. Billing → Budgets & alerts → presupuesto de 5–10 USD con alertas al 50/90/100 %. **Las alertas no detienen el gasto**: solo avisan.
6. Al terminar: revoca o elimina la clave, o baja las cuotas a 0.

## Plan de pruebas reales (proyecto «SafeBite-Test», presupuesto orientativo ≤ 5 €)
Cálculo: «Places UI Kit (Advanced)» cuesta 5 USD/1.000 eventos con 5.000 gratis al mes por cuenta (lista oficial global, 2026-11-19); sin tope gratuito, 5 € ≈ 900–1.000 eventos. El plan siguiente prevé ≈ 70–120 unidades de riesgo (peor caso si cada local de una lista contara: ≈ 400–500). **Tope de la página: 120. Cuota diaria de Google (si existe): 150.** Las alertas de presupuesto avisan pero **no limitan**; los límites efectivos son las cuotas, la restricción de la clave y el tope de la página.

| # | Prueba | Cómo (botones) | Unidades aprox. |
|---|---|---|---|
| 1 | Restaurantes en Tarragona, Reus, Barcelona | ciudad → «Buscar en esta zona» (modo A, 10) | 1 por búsqueda |
| 2 | Genérica vs «sin gluten» | «Comparar consultas A/B» (marca 3 términos) | 1 + términos |
| 3 | Locales no anunciados «sin gluten» con reseñas | Escaneo (modo A) tras la comparación → «candidatos ocultos» | 10 + 2 |
| 4 | `searchReviewsCount` por local sin abrir fichas | «Escaneo automático» (columna «recuento») | 10 + 1 |
| 5 | Solo coincidencias | «Mostrar solo coincidencias» | 1 |
| 6 | Orden por relevancia | «Ordenar por recuento» (lee el orden devuelto) | 1 |
| 7 | es / ca / en | marca términos de cada idioma (+ extras) en comparación y escaneo | variable |
| 8 | Eventos facturables | Diagnóstico + «Conciliación con Cloud Billing» | — |
| 9 | Aspecto real | pestañas Resultados / Ficha / Lista; tú haces las capturas | — |
| 10 | Móvil | DevTools «dispositivo» y, si quieres, el móvil real (ver abajo) | — |

Orden recomendado: 1 → 2 → 4 → 3 → 5 → 6 → 7 → 9 → 10 → (24–48 h después) 8. La batería completa y el experimento por término cuestan más: úsalos al final y con pocos locales/términos. Nada de esto se debe tomar como garantía de seguridad para celíacos ni como autorización de Google para ordenar o filtrar en producción (pendiente de su respuesta).

**Móvil real:** abre `http://<IP-de-tu-ordenador>:8080/index.html` desde el móvil (misma wifi), arrancando el servidor con `python3 -m http.server 8080 --bind 0.0.0.0` y **añadiendo ese referente** (`http://<IP>:8080/*`) a la clave. Quita ese referente al terminar.


### Prueba completa de un clic
Con el mapa cargado y un tope de **60**, el botón **«▶ Prueba completa»** hace, tras una sola confirmación: búsqueda A en Tarragona (10) → escaneo de 10 locales con el término de control «pizza» → escaneo con «gluten» → búsqueda B «restaurantes sin gluten» → escaneo con «gluten». Cuesta ≈ 38 unidades de riesgo (comprueba antes que la cuota diaria «Advanced Query Requests per day» tenga ≥ 45 libres). Deja la pestaña a primer plano. Al final muestra un **informe de texto** (sin claves ni textos de reseñas) para copiar. Si el primer escaneo no recibe ningún `gmp-load` del elemento de reseñas, se detiene para no gastar cuota.

## Probar
1. `?mock=1` primero para familiarizarte (el contador y los paneles funcionan igual).
2. Modo real: pega la clave, sube el tope si vas a hacer el experimento completo, marca la autorización y carga.
3. Ciudad → «Buscar en esta zona» → clic en un resultado o marcador → pestaña **Ficha**.
4. «Sembrar con los primeros resultados» y «Lista SafeBite (prueba)» para ver la combinación con datos propios.
5. **Batería de acciones** → pestaña **Diagnóstico** → exporta CSV/JSON.
6. **Experimento de términos** → pestaña **Términos** → exporta.
7. **24–48 h después**, compara los totales con Cloud Billing → Reports → agrupar por SKU («Places UI Kit (Advanced)»). Ese informe (no la página) dice qué se factura.
