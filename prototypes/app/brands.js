// Colores de marca candidatos: [relleno, pulsado, texto sobre relleno, color de texto/icono sobre blanco o gris 50, nombre]
// Todos verificados AA (contrast.test.mjs). El relleno vivo lleva texto oscuro cuando el blanco no llega a 4.5:1.
export const BRANDS = {
  blue: ["#1F5BFF", "#1747CC", "#FFFFFF", "#1F5BFF", "Azul"],
  orange: ["#FF8A00", "#E67A00", "#0E1726", "#A64D00", "Naranja vivo"],
  tangerine: ["#F97316", "#DE6410", "#0E1726", "#B45309", "Mandarina"],
  green: ["#12B76A", "#0FA05B", "#0E1726", "#067647", "Verde"],
  teal: ["#0E7C86", "#0B6169", "#FFFFFF", "#0E7C86", "Turquesa"],
  violet: ["#6B3FE0", "#5430B8", "#FFFFFF", "#6B3FE0", "Violeta"],
  graphite: ["#0E1726", "#2A3447", "#FFFFFF", "#0E1726", "Grafito"],
};
