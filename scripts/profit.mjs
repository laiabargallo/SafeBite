// Modelo de rentabilidad de SafeBite (HIPÓTESIS, no previsión). Reproduce y CORRIGE las tablas de docs/viabilidad-economica.md.
// Uso: node scripts/profit.mjs            (imprime tablas en Markdown)
// Precios: lista oficial global en USD por 1.000 eventos (ver src/costs.ts). Perfiles de uso: supuestos propios, no medidos.
const INF = Infinity, BOUNDS = [1e5, 5e5, 1e6, 5e6, INF];
const SKU = {
  ts_ea: [1000, [40, 32, 24, 12, 3.4]], ts_pro: [5000, [32, 25.6, 19.2, 9.6, 2.4]], det_ea: [1000, [25, 20, 15, 7.5, 2.28]],
  det_pro: [5000, [17, 13.6, 10.2, 5.1, 1.28]], photo: [1000, [7, 5.6, 4.2, 2.1, 0.53]], ac: [10000, [2.83, 2.27, 1.7, .85, .21]],
  maps: [10000, [7, 5.6, 4.2, 2.1, .53]], uipro: [5000, [5, 4, 3, 1.5, .38]], uiac: [10000, [10, 8, 6, 3, .8]],
};
export const cost = (k, n) => { const [cap, t] = SKU[k]; if (n <= cap) return 0; let c = 0, f = cap; BOUNDS.forEach((b, i) => { const u = Math.min(n, b); if (u > f) { c += (u - f) / 1000 * t[i]; f = u; } }); return c; };
export const PROFILES = {
  low: { s: 2, ex: .1, ph: 4, inf: .3, ac: 6, nm: 1, mt: 2, ck: 1, mp: 4 },
  med: { s: 4, ex: .25, ph: 6, inf: .5, ac: 12, nm: 2, mt: 4, ck: 2, mp: 6 },
  high: { s: 15, ex: .4, ph: 8, inf: 1, ac: 40, nm: 6, mt: 12, ck: 8, mp: 20 },
  free: { s: 3, ex: .05, ph: 4, inf: .2, ac: 8, nm: 1, mt: 2, ck: 1, mp: 5 },       // gratuito con tope de 3 búsquedas/mes
  prem: { s: 12, ex: .3, ph: 6, inf: .7, ac: 30, nm: 4, mt: 8, ck: 5, mp: 15 },    // premium «típico»
  premCap: { s: 60, ex: .3, ph: 6, inf: .7, ac: 40, nm: 6, mt: 8, ck: 8, mp: 20 }, // premium que agota su tope de 60 búsquedas
};
/** Modelo A: Places API optimizado (NO permitido en el EEA; solo referencia). */
function usageApi(u, p) {
  const s = u * p.s;
  return { ts_ea: s * (1 + p.ex * 2), photo: s * Math.max(p.ph - 2, 2), det_ea: s * p.inf * .2 + u * p.ck * .5, ts_pro: u * (p.nm + p.mt * .1), ac: u * p.ac * .7 * .4, det_pro: u * p.ck * .5, maps: u * p.mp * .6 };
}
/** Modelo B: Places UI Kit. `perItem` = eventos Pro por local de cada lista (1 = hipótesis (a); ~10 = hipótesis (b)). */
function usageUi(u, p, perItem = 1) {
  const s = u * p.s, searches = s * (1 + p.ex) + u * p.nm, opens = s * p.inf + u * p.ck, lists = u * 2;
  return { uipro: searches * perItem + opens + lists, uiac: u * p.ac / 4, maps: u * p.mp * .6 };
}
const total = us => Object.entries(us).reduce((a, [k, v]) => a + cost(k, v), 0);
export function mix(N, conv, model, free = PROFILES.free, prem = PROFILES.prem) {
  const f = N * (1 - conv), pn = N * conv, acc = {};
  for (const [pr, c] of [[free, f], [prem, pn]]) for (const [k, v] of Object.entries(model(c, pr))) acc[k] = (acc[k] || 0) + v;
  return total(acc);
}
export const MODELS = { "Places API (referencia, no EEA)": usageApi, "UI Kit (a) 1 evento/lista": (u, p) => usageUi(u, p, 1), "UI Kit (b) ~10 eventos/lista": (u, p) => usageUi(u, p, 10) };
/** Ingreso neto por suscriptor y mes en USD: precio con IVA incluido → sin IVA → menos comisión de tienda. */
export const net = (price, { vat = .21, fee = .15, fx = 1 } = {}) => price / (1 + vat) * (1 - fee) * fx;
export function breakeven(N, price, model, opt, prem) {
  for (let c = 1; c <= 600; c++) { const cv = c / 1000; if (N * cv * net(price, opt) >= mix(N, cv, model, PROFILES.free, prem)) return cv; }
  return null;
}
const r = n => Math.round(n).toLocaleString("es-ES");
const pct = v => v == null ? ">60 %" : (v * 100).toFixed(1).replace(".", ",") + " %";
if (import.meta.url === `file://${process.argv[1]}`) {
  const scen = [{ vat: 0, fee: .15, tag: "SIN IVA, comisión 15 % (como en el estudio anterior)" }, { vat: .21, fee: .15, tag: "CORREGIDO: IVA 21 % incluido en el precio, comisión 15 %" }, { vat: .21, fee: .30, tag: "CORREGIDO: IVA 21 %, comisión 30 % (tiendas móviles, año 1 de suscripción)" }];
  for (const [name, model] of Object.entries(MODELS)) {
    console.log(`\n### ${name}\n`);
    console.log("Coste mensual Google (USD) con gratuitos limitados y 5 % de conversión:", [1000, 10000, 50000].map(N => `${N}: ${r(mix(N, .05, model))}`).join(" · "));
    for (const o of scen) {
      console.log(`\n**${o.tag}** — conversión de equilibrio (suscriptores de pago / usuarios activos)\n`);
      console.log("| Usuarios | 2,99 € | 4,99 € | 7,99 € | 7,99 € con premium al tope |\n|---|---|---|---|---|");
      for (const N of [1000, 10000, 50000]) console.log(`| ${r(N)} | ${[2.99, 4.99, 7.99].map(p => pct(breakeven(N, p, model, o))).join(" | ")} | ${pct(breakeven(N, 7.99, model, o, PROFILES.premCap))} |`);
    }
    const o = scen[1];
    console.log("\n**Resultado neto mensual (USD), escenario corregido IVA 21 % + comisión 15 %**\n\n| Usuarios · conv. | Coste Google | 2,99 € | 4,99 € | 7,99 € |\n|---|---|---|---|---|");
    for (const N of [1000, 10000, 50000]) for (const cv of [.02, .05, .08]) { const c = mix(N, cv, model); console.log(`| ${r(N)} · ${cv * 100} % | ${r(c)} | ${[2.99, 4.99, 7.99].map(p => r(N * cv * net(p, o) - c)).join(" | ")} |`); }
  }
  console.log(`\nIngreso neto por suscriptor/mes (USD, fx 1:1): ${[2.99, 4.99, 7.99].map(p => `${p} € → sin corregir ${net(p, { vat: 0 }).toFixed(2)} · corregido ${net(p).toFixed(2)} · comisión 30 % ${net(p, { fee: .3 }).toFixed(2)}`).join(" | ")}`);
  console.log(`Coste por usuario premium (10.000 usuarios, todo premium): típico ${(mix(1e4, 1, usageApi, PROFILES.free, PROFILES.prem) / 1e4).toFixed(2)} USD (Places API) · al tope de 60 búsquedas ${(mix(1e4, 1, usageApi, PROFILES.free, PROFILES.premCap) / 1e4).toFixed(2)} USD`);
}
