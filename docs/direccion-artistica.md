# SafeBite · Dirección artística (v3, propuesta única)

> Sustituye por completo las propuestas A/B/C y la v2 (crema/musgo). Propuesta de diseño: no integrada en la app.

## Idea
**Claridad técnica.** Una interfaz blanca y silenciosa donde el mapa y las fotos ponen el contenido, y un único azul señala lo importante: **lo verificado**. Referencias de uso del espacio: Airbnb (foto grande, pines con dato), Apple Maps (hoja inferior, filtros sobre el mapa), TheFork y Too Good To Go (color de marca decidido, carruseles), Linear (limpieza y tipografía).

## Paleta (un color + neutros)
| Token | Valor | Uso |
|---|---|---|
| Blanco | #FFFFFF | fondo |
| Gris 50 | #F4F6F9 | superficies secundarias |
| Tinta | #0E1726 · #3C4757 · #5A6577 | texto principal / secundario / atenuado |
| Línea | #E3E7EE | separadores de 1 px |
| **Azul SafeBite** | **#1F5BFF** (pulsado #1747CC) | marca, acciones, filtros activos y **verificado** |
| Rojo funcional | #C42B2B | avisos de contaminación cruzada, errores, favorito |
Sin beige, marrón ni amarillo; sin pasteles; sin degradados; sin bordes negros. Solo una sombra suave para lo que flota sobre el mapa. Contraste AA verificado (`contrast.test.mjs`).

## Tipografía
**Geist** (variable, OFL) para todo: títulos 650 con tracking ajustado (32/22/20 px), cuerpo 16 px, secundario 14–15 px, mínimo 13 px. Cifras tabulares. Sin serif, sin monoespaciada decorativa.

## Formas
Esquinas de 8–12 px de forma coherente (fotos 10, controles 10–12). Solo círculos donde el icono lo pide (favorito, atrás). Líneas finas grises en lugar de cajas.

## Composición (móvil)
1. Mapa a pantalla completa en grises fríos; flotan el buscador (filtros avanzados dentro) y una fila de filtros rápidos (Todos · Verificados · Protocolo+ · 100 %).
2. **Pines con dato** (como Airbnb): etiqueta con el nivel; **azul con sello = verificado**, blanco = declarado, tinta = seleccionado. Al tocar un pin, vista previa del local.
3. Hoja inferior arrastrable (3 posiciones, sigue el dedo 1:1): carrusel «Verificados cerca de ti» y lista «Todos los locales». Cada local: foto grande, nombre, tipo · distancia y **una línea de seguridad** (sello + estado · nivel).
4. Ficha a pantalla completa: galería a sangre con contador, nombre, y **la seguridad primero** en un bloque gris (sello, fechas, clasificación, protocolos, aviso). Luego evidencias, reseñas (marcador), contacto, reportar. Barra fija: «Cómo llegar» + llamar.
5. Pestañas inferiores (Explorar, Favoritos, Proponer, Perfil), activa en azul.
6. Escritorio: carril de iconos + panel izquierdo de 420 px (buscador, filtros, lista o ficha) + mapa.

## Fotos
Diseñado para fotografía gastronómica real. La ranura carga `assets/photos/<id>-<n>.jpg` si se registra en `photos.js`; mientras tanto, un gris neutro con icono de cámara y la etiqueta **«Foto ilustrativa»**. Sin ilustraciones ni letras sustituyendo a la foto. Los locales sin foto muestran «Sin foto».

## Interacción
Respuesta inmediata al pulsar, easing de salida fuerte, hojas con curva tipo iOS, todo interrumpible, `prefers-reduced-motion`, ajustes táctiles (sin flash gris, `dvh`, inputs de 16 px).

## Qué no cambia
Mapa de Google, Places, clasificación, verificaciones, Supabase. Mapa y datos del prototipo son simulados y están rotulados.
