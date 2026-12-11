// Contraste WCAG AA de la paleta v2. Uso: node contrast.test.mjs [-v]
const C = { bg: "#FFFFFF", bg2: "#F4F6F9", ink: "#0E1726", ink2: "#3C4757", mute: "#5A6577", edge: "#6F7A8C", brand: "#1F5BFF", brandD: "#1747CC", danger: "#C42B2B", white: "#FFFFFF" };
const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const PAIRS = [["ink", "bg", 4.5, "texto principal"], ["ink2", "bg", 4.5, "texto secundario"], ["mute", "bg", 4.5, "texto atenuado"], ["ink2", "bg2", 4.5, "secundario sobre gris"], ["mute", "bg2", 4.5, "atenuado sobre gris"],
  ["brand", "bg", 4.5, "azul de marca / verificado (texto)"], ["brand", "bg2", 4.5, "azul sobre gris (texto)"], ["white", "brand", 4.5, "botón principal y chip activo"], ["white", "brandD", 4.5, "pulsado"], ["danger", "bg", 4.5, "aviso/error (texto)"], ["danger", "bg2", 4.5, "aviso sobre gris"],
  ["white", "ink", 4.5, "etiqueta sobre oscuro"], ["edge", "bg", 3, "borde de control (no texto)"], ["brand", "bg", 3, "icono verificado"]];
let fail = 0;
for (const [k, [c, d]] of Object.entries({ blue: ["#1F5BFF", "#1747CC"], orange: ["#C2410C", "#9A3412"], teal: ["#0E7C86", "#0B6169"], violet: ["#6B3FE0", "#5430B8"] })) {
  for (const [a, b, min, n] of [[c, "#FFFFFF", 4.5, "marca sobre blanco"], [c, "#F4F6F9", 4.5, "marca sobre gris 50"], ["#FFFFFF", c, 4.5, "blanco sobre marca"], ["#FFFFFF", d, 4.5, "blanco sobre marca pulsada"]]) { const r = ratio(a, b); if (r < min) { fail++; console.log(`FALLA ${k} · ${n} = ${r.toFixed(2)}`); } }
}
for (const [a, b, min, d] of PAIRS) { const r = ratio(C[a], C[b]); const ok = r >= min; if (!ok) fail++; if (!ok || process.argv.includes("-v")) console.log(`${ok ? "OK  " : "FALLA"} ${d}: ${a} sobre ${b} = ${r.toFixed(2)} (mín ${min})`); }
console.log(fail ? `\n${fail} pares NO cumplen` : `Todos los pares cumplen WCAG AA (${PAIRS.length})`); process.exit(fail ? 1 : 0);
