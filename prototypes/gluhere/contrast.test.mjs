// Contraste WCAG AA de los pares texto/fondo de cada concepto.
const L = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const cr = (a, b) => { const [x, y] = [L(a), L(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
const sets = {
 norte: [["ink/bg", "#0F2F2E", "#F1F3F2", 4.5], ["ink2/bg", "#4B6160", "#F1F3F2", 4.5], ["ok/bg", "#0B7452", "#F1F3F2", 4.5], ["warn/bg", "#9E4410", "#F1F3F2", 4.5], ["ink2/surface2", "#4B6160", "#E6EAE9", 4.5], ["ink/chip", "#0F2F2E", "#E3E8E7", 4.5], ["white/brand", "#FFFFFF", "#0F2F2E", 4.5], ["ok/white", "#0B7452", "#FFFFFF", 4.5]],
 ruta: [["ink/bg", "#EDF2F6", "#0C1520", 4.5], ["ink2/bg", "#9EB0C2", "#0C1520", 4.5], ["ink2/surface", "#9EB0C2", "#162130", 4.5], ["ok/surface", "#62E2A9", "#162130", 4.5], ["warn/bg", "#FFB45A", "#0C1520", 4.5], ["brand text/bg", "#D7F36B", "#0C1520", 4.5], ["on-brand/brand", "#0C1520", "#D7F36B", 4.5], ["ink/surface", "#EDF2F6", "#162130", 4.5]],
 mercado: [["ink/bg", "#161B22", "#F5F6F3", 4.5], ["ink2/bg", "#505B66", "#F5F6F3", 4.5], ["ok/bg", "#0C7A55", "#F5F6F3", 4.5], ["warn/bg", "#9B4410", "#F5F6F3", 4.5], ["white/forest", "#FFFFFF", "#1D4A38", 4.5], ["white/cobalt", "#FFFFFF", "#2441A8", 4.5], ["white/plum", "#FFFFFF", "#582A5B", 4.5], ["white/teal", "#FFFFFF", "#0B5A66", 4.5], ["white/ink", "#FFFFFF", "#1C2535", 4.5], ["forest/white (botón)", "#1D4A38", "#FFFFFF", 4.5], ["cobalt/white (botón)", "#2441A8", "#FFFFFF", 4.5], ["plum/white (botón)", "#582A5B", "#FFFFFF", 4.5], ["teal/white (botón)", "#0B5A66", "#FFFFFF", 4.5], ["ink/white (botón)", "#1C2535", "#FFFFFF", 4.5]],
};
sets.mezcla = sets.mercado;
let bad = 0; for (const [k, ps] of Object.entries(sets)) for (const [n, f, b, min] of ps) { const r = cr(f, b); if (r < min) { bad++; console.log(`✗ ${k} ${n}: ${r.toFixed(2)}`); } }
console.log(bad ? `${bad} pares fallan` : "Todos los pares cumplen WCAG AA"); process.exit(bad ? 1 : 0);
