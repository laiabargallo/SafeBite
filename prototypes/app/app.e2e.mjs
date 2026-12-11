// Comprobaciones del prototipo v2. Uso: python3 -m http.server 8124 (en esta carpeta) y: node app.e2e.mjs [puerto]
import { createRequire } from "module"; const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const port = process.argv[2] || "8124", base = `http://localhost:${port}/index.html`; let ok = 0, bad = 0; const check = (c, m) => { c ? ok++ : (bad++, console.log("FALLA:", m)); };
const b = await chromium.launch();
for (const [w, h, dev] of [[390, 844, "móvil"], [1440, 900, "escritorio"]]) {
  const pg = await b.newPage({ viewport: { width: w, height: h } }), errs = [], ext = [];
  pg.on("console", m => m.type() === "error" && errs.push(m.text())); pg.on("pageerror", e => errs.push(e.message)); pg.on("request", r => { if (!r.url().startsWith(`http://localhost:${port}/`) && !r.url().startsWith("data:")) ext.push(r.url()); });
  const go = q => pg.goto(`${base}?bar=0&${q}`).then(() => pg.waitForSelector("#stage"));
  await go(""); check((await pg.locator(".row:not(.tile)").count()) === 9, `${dev}: 9 filas`); check((await pg.locator(".pin").count()) === 9, `${dev}: 9 pines`);
  check((await pg.locator(".nav button").count()) === 4, `${dev}: 4 pestañas`);
  await pg.click("[data-act=q-verified]"); check((await pg.locator(".row:not(.tile)").count()) === 3, `${dev}: verificados = 3`); await pg.click("[data-act=q-all]");
  await pg.click(".fbtn"); check(await pg.locator("#filters").isVisible(), `${dev}: filtros abren`); await pg.keyboard.press("Escape");
  await pg.click(".pin >> nth=0"); check((await pg.locator(".pin[data-sel=true]").count()) === 1, `${dev}: pin seleccionable`);
  if (w < 800) check(await pg.locator(".preview").isVisible(), `${dev}: vista previa al tocar pin`);
  for (const m of ["loading", "empty", "error"]) { await go(`mode=${m}`); check(m === "loading" ? (await pg.locator(".skel").count()) > 0 : (await pg.locator(".state").count()) > 0, `${dev}: estado ${m}`); }
  await go("screen=detail&id=r1"); const t = await pg.locator("#detail").innerText();
  check(/Verificado por SafeBite/.test(t) && /garantiza/.test(t) && /sin gluten/i.test(t), `${dev}: ficha con sello, clasificación y aviso`);
  check(/Foto ilustrativa/.test(t), `${dev}: foto rotulada ilustrativa`); const bb = await pg.locator("#safety").boundingBox(); check(bb.y < h, `${dev}: seguridad visible sin desplazarse mucho`);
  await go("screen=detail&id=r5"); check(/Sin foto/i.test(await pg.locator("#detail").innerText()), `${dev}: local sin foto no inventa imagen`);
  await go("screen=detail&id=r4"); check(/Aviso|contaminaci|cruzada/i.test(await pg.locator("#detail").innerText()), `${dev}: aviso visible en la ficha`);
  for (const l of ["ca", "en", "fr"]) { await go(`lang=${l}`); check(!/undefined|\[object/.test(await pg.locator("body").innerText()), `${dev}: idioma ${l}`); }
  for (const s of ["favorites", "profile", "register", "onboarding", "admin"]) { await go(`screen=${s}`); check((await pg.locator(".dtag").count()) === 1, `${dev}: ${s} rotulada como propuesta`); }
  for (const s of ["login", "propose", "report"]) { await go(`screen=${s}`); check((await pg.locator(".page").count()) === 1, `${dev}: ${s} se muestra`); }
  if (w < 800) { // gesto de la hoja: arrastrar hacia arriba la lleva a «full»
    await go(""); const g = await pg.locator(".grab").boundingBox(); await pg.mouse.move(g.x + g.width / 2, g.y + 10); await pg.mouse.down(); await pg.mouse.move(g.x + g.width / 2, g.y - 260, { steps: 8 }); await pg.mouse.up(); await pg.waitForTimeout(500);
    check((await pg.locator("#sheet").getAttribute("data-d")) === "full", `${dev}: arrastrar la hoja la abre`);
  }
  check(errs.length === 0, `${dev}: sin errores de consola ${errs.join("|")}`); check(ext.length === 0, `${dev}: sin peticiones externas ${ext.join(",")}`); await pg.close();
}
await b.close(); console.log(`${ok} OK · ${bad} fallos`); process.exit(bad ? 1 : 0);
