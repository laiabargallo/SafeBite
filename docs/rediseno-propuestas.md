# Rediseño de SafeBite · tres propuestas (etapa 1)

> **Propuesta de diseño, no integrada.** Rama `design/redesign-proposals` (basada en `feat/classification-model`). No se ha tocado `src/`, Supabase, la integración con Google ni las reglas de clasificación. Mapa, fotos y datos son **simulados y están rotulados**; no hay peticiones a Google (verificado por el test e2e).

## Cómo abrirlo
```bash
cd prototypes/redesign && python3 -m http.server 8123
```
Abrir `http://localhost:8123/` (hub con las tres en móvil) o `a/`, `b/`, `c/`. Barra superior del prototipo: pantalla, estado (normal/cargando/vacío/error) e idioma. Parámetros: `?screen=detail&id=r5&lang=ca&mode=empty&filters=1&view=map&bar=0`.

## Diferencias
| | A · Minimalista y cálida | B · Moderna y tecnológica | C · Premium y gastronómica |
|---|---|---|---|
| Idea | Mapa protagonista + hoja inferior arrastrable (peek/half/full) | Mapa arriba, lista compacta debajo; panel de control | Lista editorial; el mapa es una vista aparte |
| Tarjeta | Vertical, foto 16:10 | Fila compacta, foto a la izquierda | «Hero» 4:5 con nombre serif sobre la foto |
| Tipografía | Bricolage Grotesque + Inter | DM Sans + monoespaciada | Fraunces + Inter |
| Primario | Melocotón | Carbón | Verde profundo |
| Escritorio | Lista 440 px + mapa | Filtros · lista · mapa (3 columnas) | Lista 2 columnas + mapa |
| Fortaleza | Cálida, directa, pocas cosas | Densidad de datos, escalable, filtrado siempre visible | Fotos y marca, sensación premium |
| Riesgo | Hoja grande tapa mapa | Más técnica, menos «apetecible» | Menos locales por pantalla; depende de fotos reales |

Recomendación orientativa: A como base de móvil por su equilibrio; elementos de B (filtros fijos en escritorio) y de C (tarjeta hero cuando haya fotos reales) son combinables. La decisión es tuya.

## Cobertura
Implementado en los prototipos (simulado): exploración con mapa, buscar en esta zona, filtros rápidos y avanzados (clasificación, fiabilidad, reseñas de Google, distancia), lista, estados cargando/vacío/error, ficha completa, login (enlace mágico/Google existen hoy), proponer, reportar, admin.
**Propuestas de diseño que hoy no existen en la app** (rotuladas así en pantalla): favoritos, registro, perfil, onboarding.
Reseñas de Google en la ficha: solo un marcador que explica que requiere integración autorizada; no se muestran reseñas inventadas. Fotos: ilustraciones generadas, etiquetadas «Imagen simulada»; los locales sin foto muestran «Sin foto».

## Pendiente de tu aprobación
Elegir A, B, C o una combinación. Después se integraría en la app real por fases. No se ha integrado nada.
