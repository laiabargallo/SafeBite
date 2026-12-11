# SafeBite · Sistema de diseño (propuesta)

> **Propuesta de diseño.** Documenta los prototipos de `prototypes/redesign/`. No está integrado en la app.
> Los tokens viven en `prototypes/redesign/shared/tokens.js` (única fuente) y `contrast.test.mjs` verifica WCAG AA.

## Color
Los pasteles (melocotón, salvia, miel) son **rellenos**; el texto sobre ellos es carbón. El texto de color usa las variantes «-ink».

| Token | A Cálida | B Tecnológica | C Gastronómica | Uso |
|---|---|---|---|---|
| bg | #FCF9F4 | #F8F6F0 | #F9F4EA | fondo |
| ink / ink2 / mute | #292E2C / #454C48 / #5F6863 | ídem | ídem | texto principal / secundario / terciario |
| primary | #F4B68C (texto carbón) | #292E2C | #2E4A3B | acción principal |
| sage / honey / peach | #B9CDB9 / #F5D98E / #F4B68C | ídem | ídem | rellenos de nivel (tinte suave + medidor) |
| verified | #2B5841 | #26503B | #2E4A3B | **verificado por SafeBite**: sólido, el elemento más fuerte |
| danger | #A93A28 | | | avisos (contaminación cruzada), errores |

Resultado: 21 pares texto/fondo × 3 propuestas cumplen AA (≥4.5:1 texto, ≥3:1 elementos).

## Tipografía
A: Bricolage Grotesque + Inter · B: DM Sans + monoespaciada para datos · C: Fraunces (serif) + Inter. Todas OFL, locales. Cuerpo 16 px; texto mínimo 12 px (solo etiquetas).

## Espaciado, radios, sombras
Escala 4/8/12/16/20/24/32/40. Radios: A 22 px y botones píldora; B 14 px/12 px; C 26 px/14 px. Sombras difusas y de baja opacidad (nunca duras); B usa hairlines en lugar de sombra.

## Componentes
- **Botones:** primary, soft, ghost; mínimo 48 px de alto; estados hover/active/focus-visible (anillo 3 px)/disabled.
- **Chips de filtro:** 40 px; `aria-pressed`; contador de filtros activos.
- **Tarjeta de local:** foto (o estado «sin foto»), nombre, tipo · distancia, chip de verificación, chip de nivel, favorito. Resto de información, en la ficha.
- **Seguridad y verificación:** chip *Verificado* (verde sólido + escudo), *Pendiente de revisión/Caducada* (miel + reloj), *Sin verificar* (contorno). Nivel 0–3 con medidor de 3 puntos + texto: nunca solo color. Aviso de contaminación cruzada en rojo con icono. Frase fija «SafeBite orienta pero no garantiza…».
- **Formularios:** etiqueta visible, campo 48 px, foco con anillo, mensajes con `role=status`.
- **Diálogos / hojas:** filtros como hoja modal (móvil), cajón (escritorio A/C) o raíl fijo (B escritorio); Esc cierra; `aria-modal`.
- **Estados:** cargando (esqueletos), vacío, error con «Reintentar».
- **Iconos:** trazo 1.8 px, 24 px, `currentColor`.

## Breakpoints
Móvil < 1024 px (navegación inferior de 4 pestañas) · escritorio ≥ 1024 px (barra superior; A: lista 440 + mapa; B: filtros 272 + lista 440 + mapa; C: lista 2 columnas + mapa).

## Accesibilidad (WCAG AA)
Contraste verificado; foco visible; pines como botones con nombre; tarjeta con enlace extendido y favorito independiente; objetivos ≥44 px; `prefers-reduced-motion`; salto al contenido; 4 idiomas (ca, es, en, fr).
