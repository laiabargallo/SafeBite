// Comprueba WCAG 2.2 AA de cada par texto/fondo de las tres propuestas. Uso: node contrast.test.mjs
import { TOKENS } from "./shared/tokens.js";
const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = h => { const n = parseInt(h.slice(1), 16); return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// [texto, fondo, mínimo, descripción]
export const PAIRS = [
  ["ink", "bg", 4.5, "texto principal"], ["ink", "surface", 4.5, "texto en tarjeta"], ["ink", "surface2", 4.5, "texto en superficie secundaria"],
  ["ink2", "bg", 4.5, "texto secundario"], ["ink2", "surface", 4.5, "texto secundario en tarjeta"], ["mute", "bg", 4.5, "texto atenuado"], ["mute", "surface", 4.5, "texto atenuado en tarjeta"],
  ["primaryInk", "bg", 4.5, "enlaces"], ["primaryInk", "surface", 4.5, "enlaces en tarjeta"], ["onPrimary", "primary", 4.5, "botón principal"],
  ["ink", "peach", 4.5, "texto sobre melocotón"], ["ink", "sage", 4.5, "texto sobre salvia"], ["ink", "honey", 4.5, "texto sobre miel"],
  ["ink", "sky", 4.5, "texto sobre azul"], ["ink", "lilac", 4.5, "texto sobre lila"], ["ink", "rose", 4.5, "texto sobre rosa"], ["ink", "skySoft", 4.5, "etiqueta azul"], ["ink", "lilacSoft", 4.5, "etiqueta lila"], ["ink", "roseSoft", 4.5, "etiqueta rosa"], ["ink", "mint", 4.5, "texto sobre menta"],
  ["sageInk", "sageSoft", 4.5, "etiqueta salvia"], ["honeyInk", "honeySoft", 4.5, "etiqueta miel"], ["ink", "peachSoft", 4.5, "etiqueta melocotón"],
  ["danger", "surface", 4.5, "error"], ["danger", "dangerSoft", 4.5, "error sobre fondo suave"], ["onVerified", "verified", 4.5, "sello verificado"],
  ["focus", "bg", 3, "anillo de foco (no texto)"], ["focus", "surface", 3, "anillo de foco en tarjeta (no texto)"],
];
let fail = 0;
for (const [id, t] of Object.entries(TOKENS)) for (const [a, b, min, d] of PAIRS) {
  const r = ratio(t[a], t[b]); const ok = r >= min;
  if (!ok) fail++;
  if (!ok || process.argv.includes("-v")) console.log(`${ok ? "OK  " : "FALLA"} ${id} · ${d}: ${a} ${t[a]} sobre ${b} ${t[b]} = ${r.toFixed(2)} (mín ${min})`);
}
console.log(fail ? `\n${fail} pares NO cumplen` : `\nTodos los pares cumplen WCAG AA (${Object.keys(TOKENS).length} propuestas × ${PAIRS.length} pares)`);
process.exit(fail ? 1 : 0);
