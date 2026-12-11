# GluHere · dirección artística — tres conceptos

> Prototipos visuales en `prototypes/gluhere/` (rama `design/redesign-proposals`). Datos ficticios, mapa simulado, fotos **ilustrativas** con licencia libre (ver `docs/fotos-ilustrativas.md`). No se ha tocado `src/`, Supabase, Google ni la lógica de clasificación. Hay que **elegir** uno antes de integrar nada.

## Premisa común
GluHere no es una app médica, un directorio ni una herramienta administrativa: es una app para **salir a comer con ganas y con calma**. Libertad, descubrimiento, confianza. La información de seguridad (nivel 0–3, verificado/declarado, fecha de verificación, protocolos, evidencias, avisos, reseñas de Google, reportar un problema) **se conserva entera**: cambia cómo se presenta, no qué se dice.

Se evita: tarjetas con borde, sombras marcadas, degradados decorativos, etiquetas multicolor, fotos sustituidas por rectángulos grises, plantillas SaaS. La foto es la protagonista; el sello GluHere (disco con mordisco y marca ✓) es la única marca gráfica y aparece como señal de verificación.

## Comparativa
| | **A · Norte** | **B · Ruta** | **C · Mercado** |
|---|---|---|---|
| Idea | Diario editorial escandinavo | Mapa inmersivo nocturno | Revista de bloques de color |
| Composición | Lista asimétrica con ritmo (portada, pareja desplazada, filas); mucho aire | Mapa a pantalla completa + carrusel inferior compacto | Feed vertical a pantalla completa, un local por pantalla; portada propia |
| Tipografía | Fraunces (serif de contraste) + Instrument Sans | Unbounded (ancha) + Space Grotesk | Bricolage Grotesque + DM Sans |
| Navegación | Pestañas de texto con filete; mapa/lista con botón central; riel lateral en escritorio | Dock oscuro con icono; chips flotantes; botón Lista; panel lateral en escritorio | Segmentado Explorar/Mapa arriba + dock flotante; cuadrícula de bloques en escritorio |
| Color | Gris frío #F1F3F2, abeto #0F2F2E, verde verificado #0B7452 | Noche #0C1520, citron #D7F36B, verde menta #62E2A9 | Blanco roto #F5F6F3 + bloques bosque / cobalto / ciruela / petróleo / tinta |
| Fotografía | Rectas, grandes, sin adornos | Cuadrada compacta; hero con fundido en ficha | Recorte en arco |
| Pin del mapa | Punto (relleno = verificado) | Píldora con distancia (aro verde = verificado) | Gota del color del bloque |
| Ficha | Hero 4:5 + secciones numeradas 01–05 con filetes | Hero + banda de datos (Estado/Nivel/Distancia) | Bloque de color con foto en arco + papel con secciones |
| Personalidad | Sereno, cuidado, de revista | Aventurero, tecnológico | Cercano, optimista |

## Principios de interacción (todos)
Curvas ease-out/drawer propias, `:active` con escala, `:hover` solo con puntero fino, `dvh`, inputs de 16 px, hojas interrumpibles, `prefers-reduced-motion`, cifras tabulares, objetivos táctiles ≥ 44 px, contraste WCAG AA (`contrast.test.mjs`).

## Cómo probar
`python3 -m http.server 8130` en `prototypes/gluhere/` → `/index.html`. Pruebas: `node contrast.test.mjs` y `node conceptos.e2e.mjs 8130` (168 comprobaciones: 3 conceptos × móvil/escritorio; navegación, filtros, ficha, estados, 4 idiomas, pantallas, sin errores de consola ni peticiones externas).

## Nota de honestidad
Las fotos no son de los locales y llevan siempre «Foto ilustrativa». Favoritos, registro, perfil y onboarding aún no existen en SafeBite y llevan la etiqueta «Propuesta de diseño». Las reseñas de Google son un marcador, sin reseñas inventadas.

## D · Mezcla (C Mercado + B Ruta) — elegida tras la primera ronda
- **De Mercado:** blanco roto + bloques bosque/cobalto/ciruela/petróleo/tinta, fotos en arco, Bricolage Grotesque + DM Sans, dock flotante, feed de pantalla completa (vista «Lista»).
- **De Ruta:** el mapa es la pantalla de inicio; pines en píldora con distancia (con ✓ si están verificados) del color del bloque; carrusel inferior sincronizado con los pines; banda Estado/Nivel/Distancia en la ficha; en escritorio, panel izquierdo (lista o ficha) + mapa.
- Carpeta `prototypes/gluhere/mezcla/` (reutiliza `mercado.css`). Pruebas: 224 comprobaciones OK, contraste AA.
