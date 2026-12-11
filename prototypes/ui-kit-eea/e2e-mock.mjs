// Prueba de extremo a extremo del CABLEADO con el modo simulado (sin red, sin claves). Uso: node e2e-mock.mjs [puerto]
// Valida contadores, presupuesto, marcadores sincronizados y paneles. NO valida nada de Google real.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const port = process.argv[2] || "4190";
const base = `http://localhost:${port}/index.html?mock=1`;
const out = new URL("./screenshots/", import.meta.url).pathname;
const checks = []; const ok = (n, c, extra = "") => { checks.push({ n, ok: !!c, extra }); console.log(c ? "OK  " : "FAIL", n, extra); };
const b = await chromium.launch();
const ext = []; // peticiones externas (debe estar vacío)
async function run(viewport, tag, full) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on("request", r => { const u = r.url(); if (!u.startsWith(`http://localhost:${port}/`) && !u.startsWith("data:") && !u.startsWith("blob:")) ext.push(u); });
  const errs = []; p.on("pageerror", e => errs.push(String(e))); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto(base);
  ok(`[${tag}] modo simulado visible`, await p.locator(".mockwm").isVisible());
  await p.fill("#budgetMax", "200");
  await p.click("#btnLoad"); await p.waitForFunction(() => window.__sb.state.loaded);
  ok(`[${tag}] mapa cargado`, await p.locator("#modeBadge").innerText() === "MODO SIMULADO");
  await p.selectOption("#count", "10");
  await p.click("#btnSearch"); await p.waitForFunction(() => window.__sb.state.places.length > 0, null, { timeout: 5000 });
  const n = await p.evaluate(() => window.__sb.state.places.length);
  ok(`[${tag}] resultados y marcadores sincronizados`, n > 0 && (await p.locator(".pin").count()) === n, `places=${n}`);
  await p.click("#btnSeed");
  ok(`[${tag}] datos de prueba SafeBite sembrados y marcados`, (await p.locator("#seedInfo").innerText()).includes("PRUEBA"));
  await p.evaluate(() => window.__sb.selectPlace(window.__sb.state.places[0], "test"));
  await p.waitForSelector(".sbcard");
  ok(`[${tag}] tarjeta SafeBite identificada como DATO DE PRUEBA`, (await p.locator(".sbcard .tag").innerText()).includes("DATO DE PRUEBA"));
  await p.click("#btnList"); await p.waitForTimeout(300);
  await p.click('[data-tab="results"]');
  if (full) await p.screenshot({ path: `${out}mock-${tag}-resultados.png` });
  await p.click('[data-tab="details"]'); await p.waitForTimeout(400);
  if (full) await p.screenshot({ path: `${out}mock-${tag}-ficha.png` });
  await p.click('[data-tab="list"]'); await p.waitForTimeout(200);
  if (full) await p.screenshot({ path: `${out}mock-${tag}-lista-safebite.png` });
  if (full) {
    // batería
    await p.click("#btnBattery"); await p.waitForFunction(() => window.__sb.diag.actions.some(a => a.name.startsWith("Volver")), null, { timeout: 90000 });
    const acts = await p.evaluate(() => window.__sb.diag.actions.map(a => [a.name, a.inst, a.updates, a.netTotal]));
    ok("batería: las 10 acciones registradas (+carga y ficha previa)", acts.length >= 11, JSON.stringify(acts.map(a => a[0])).slice(0, 80));
    const mover = acts.find(a => a[0].startsWith("Mover"));
    ok("mover el mapa no genera instanciaciones ni actualizaciones", mover && mover[1] === 0 && mover[2] === 0, JSON.stringify(mover));
    await p.click('[data-tab="diag"]'); await p.screenshot({ path: `${out}mock-${tag}-diagnostico.png` });
    // experimento de términos
    await p.click("#btnTerms");
    await p.waitForFunction(() => Object.keys(window.__sb.state.matrix).length >= 3 || window.__sb.diag.actions.some(a => a.name.startsWith("Experimento")), null, { timeout: 90000 }).catch(() => {});
    await p.waitForFunction(() => window.__sb.diag.actions.some(a => a.name.startsWith("Experimento")), null, { timeout: 90000 });
    const m = await p.evaluate(() => window.__sb.state.matrix);
    const first = Object.values(m)[0];
    ok("matriz de términos con los 8 términos por local", first && ["gluten", "sin gluten", "sense gluten", "gluten free", "celíaco", "celíac", "celiac", "contaminación cruzada"].every(t => t in first));
    ok("hay locales con y sin coincidencias (datos sintéticos)", Object.values(m).some(r => r.gluten > 0) && Object.values(m).some(r => r["gluten"] === 0 || r["celiac"] === 0));
    const probe = await p.evaluate(() => window.__sb.state.labInfo.perItemProbe);
    ok("sondeo por ítem de lista: sin propiedad ni eventos (gmp-load no burbujea)", probe.listHasCountProp === false && probe.itemLoadEventsSeen === 0, JSON.stringify(probe).slice(0, 90));
    await p.click('[data-tab="terms"]'); await p.screenshot({ path: `${out}mock-${tag}-terminos.png` });
    // comparar A/B, escaneo automático, filtro y orden
    await p.evaluate(() => { document.querySelectorAll("#termChecks input").forEach(i => { i.checked = ["gluten", "sense gluten", "celiac"].includes(i.value); }); });
    await p.evaluate(() => { document.getElementById("term").value = "gluten"; });
    await p.click("#btnCompare");
    await p.waitForFunction(() => window.__sb.state.compare?.length === 3, null, { timeout: 60000 });
    const cmp = await p.evaluate(() => window.__sb.state.compare);
    ok("comparación A/B para 3 términos (es, ca, en) con idioma", cmp.length === 3 && cmp.every(r => r.lang && r.A > 0), JSON.stringify(cmp.map(r => [r.term, r.lang, r.A, r.B])));
    await p.evaluate(() => { document.getElementById("term").value = "gluten"; });
    await p.click("#btnScan");
    await p.waitForFunction(() => window.__sb.state.scan, null, { timeout: 60000 });
    const sc = await p.evaluate(() => window.__sb.state.scan);
    ok("escaneo automático: recuento numérico para cada local sin abrir fichas", sc.ids.length === 10 && sc.ids.every(id => typeof sc.counts[id] === "number"), `n=${sc.ids.length}`);
    await p.screenshot({ path: `${out}mock-${tag}-escaneo.png` });
    await p.click("#scMatch"); await p.waitForFunction(() => window.__sb.state.scanOrder?.label === "solo coincidencias", null, { timeout: 15000 });
    const nMatch = sc.ids.filter(id => sc.counts[id] > 0).length;
    const so = await p.evaluate(() => window.__sb.state.scanOrder);
    ok("mostrar solo coincidencias: la lista solo tiene locales con recuento > 0", so.requested === nMatch && so.returned === nMatch && nMatch > 0 && nMatch < 10, JSON.stringify(so));
    await p.click("#scRank"); await p.waitForFunction(() => window.__sb.state.scanOrder?.label === "ordenadas por recuento", null, { timeout: 15000 });
    ok("ordenar por recuento: se lee el orden devuelto por la propiedad pública places", (await p.evaluate(() => window.__sb.state.scanOrder)).sameOrder === true);
    await p.click('[data-tab="diag"]'); await p.fill("#billed", "7");
    ok("conciliación con Cloud Billing muestra un veredicto sin inventar", (await p.locator("#reconOut").innerText()).length > 20);
    // prueba completa de un clic: informe de texto con las tres pasadas y sin claves
    await p.evaluate(() => { window.__sb.budget.max = 600; });
    await p.click("#btnFull");
    await p.waitForSelector("#fullTxt", { timeout: 120000 });
    const rep = await p.inputValue("#fullTxt");
    ok("prueba completa: informe con las 3 pasadas (A pizza, A gluten, B gluten)", rep.startsWith("INFORME PRUEBA COMPLETA") && /\[A «restaurantes»\] término «pizza»/.test(rep) && /\[A «restaurantes»\] término «gluten»/.test(rep) && /\[B «restaurantes sin gluten»\] término «gluten»/.test(rep), rep.slice(0, 80));
    ok("prueba completa: el informe no contiene claves ni texto de reseñas", !/AIza/.test(rep) && !/RESEÑA/.test(rep));
    await p.click("#btnDoc");
    await p.waitForFunction(() => document.querySelector("#fullTxt")?.value.startsWith("PRUEBA MÍNIMA"), null, { timeout: 60000 });
    ok("prueba mínima de la documentación: informe generado", (await p.inputValue("#fullTxt")).includes("ejemplo de la documentación"));
    // el presupuesto bloquea
    const bud = await p.evaluate(() => { try { window.__sb.budget.spend(10_000, "x"); return "no bloqueó"; } catch (e) { return e.message; } });
    ok("el presupuesto bloquea cuando no cabe", /Presupuesto agotado/.test(bud));
  }
  ok(`[${tag}] sin errores de página`, errs.length === 0, errs.join(" | ").slice(0, 200));
  await ctx.close();
}
await run({ width: 1440, height: 900 }, "desktop", true);
await run({ width: 390, height: 844 }, "movil", false);
ok("ninguna petición fuera de localhost (nada llega a Google)", ext.length === 0, ext.slice(0, 3).join(","));
await b.close();
const fails = checks.filter(c => !c.ok).length;
console.log(`\n${checks.length - fails}/${checks.length} comprobaciones OK`);
process.exit(fails ? 1 : 0);
