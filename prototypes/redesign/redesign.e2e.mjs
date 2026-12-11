// Comprobaciones automáticas de las 3 propuestas: sin errores de consola, sin peticiones externas, navegación, filtros, ficha, idiomas, estados.
// Uso: python3 -m http.server 8123 (en esta carpeta) y: node redesign.e2e.mjs [puerto]
import { createRequire } from "module"; const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const port = process.argv[2] || "8123", base = `http://localhost:${port}/`; let ok = 0, bad = 0;
const check = (c, m) => { c ? ok++ : (bad++, console.log("FALLA:", m)); };
const b = await chromium.launch();
for (const p of ["a", "b", "c"]) for (const [w, h, dev] of [[390, 844, "móvil"], [1440, 900, "escritorio"]]) {
  const tag = `${p.toUpperCase()} ${dev}`, pg = await b.newPage({ viewport: { width: w, height: h } });
  const errs = [], ext = []; pg.on("console", m => m.type() === "error" && errs.push(m.text())); pg.on("pageerror", e => errs.push(e.message));
  pg.on("request", r => { if (!r.url().startsWith(base) && !r.url().startsWith("data:")) ext.push(r.url()); });
  await pg.goto(`${base}${p}/index.html?bar=0`); await pg.waitForSelector(".card");
  check((await pg.locator(".card").count()) === 9, `${tag}: 9 tarjetas`);
  check((await pg.locator(".pin").count()) === 9, `${tag}: 9 pines`);
  check((await pg.locator(w > 1000 ? ".toptabs button" : ".bottomnav button").count()) === 4, `${tag}: 4 pestañas`);
  // filtros: verificados → 3
  await pg.click(".chip[data-act=q-verified]"); check((await pg.locator(".card").count()) === 3, `${tag}: filtro verificados = 3`);
  await pg.click(".chip[data-act=q-verified]");
  if (p === "b" && w > 1000) check(await pg.locator("#filters").isVisible(), `${tag}: rail de filtros visible`);
  else { await pg.click(".fbtn"); check(await pg.locator("#filters").isVisible(), `${tag}: panel de filtros abre`); await pg.keyboard.press("Escape"); }
  // estados
  for (const m of ["loading", "empty", "error"]) { await pg.goto(`${base}${p}/index.html?bar=0&mode=${m}`); await pg.waitForSelector(".list"); const t = await pg.locator(".list").innerText(); check(m === "loading" ? (await pg.locator(".skel").count()) > 0 : t.length > 10, `${tag}: estado ${m}`); }
  // ficha: info crítica visible
  await pg.goto(`${base}${p}/index.html?bar=0&screen=detail&id=r1`);
  const txt = await pg.locator(".detail").innerText();
  check(/Verificado/.test(txt) && /garantiza/.test(txt) && /sin gluten/i.test(txt), `${tag}: ficha con verificación, clasificación y aviso`);
  check((await pg.locator("#safety").boundingBox()).y < h * 1.6, `${tag}: seguridad cerca del inicio`);
  check(/simulad/i.test(await pg.locator(".gnote").innerText()), `${tag}: foto marcada como simulada`);
  await pg.goto(`${base}${p}/index.html?bar=0&screen=detail&id=r5`); check(/sin foto|Sin foto/i.test(await pg.locator(".detail").innerText()), `${tag}: local sin foto no inventa imagen`);
  // idiomas
  for (const l of ["ca", "en", "fr"]) { await pg.goto(`${base}${p}/index.html?bar=0&lang=${l}`); await pg.waitForSelector(".card"); check(!/undefined|\[object/.test(await pg.locator("body").innerText()), `${tag}: idioma ${l} sin claves rotas`); }
  // pantallas propuestas etiquetadas
  for (const s of ["favorites", "profile", "register", "onboarding", "admin"]) { await pg.goto(`${base}${p}/index.html?bar=0&screen=${s}`); check((await pg.locator(".dtag").count()) === 1, `${tag}: ${s} etiquetada como propuesta`); }
  check(errs.length === 0, `${tag}: sin errores de consola ${errs.join("|")}`); check(ext.length === 0, `${tag}: sin peticiones externas ${ext.join(",")}`);
  await pg.close();
}
await b.close(); console.log(`${ok} OK · ${bad} fallos`); process.exit(bad ? 1 : 0);
