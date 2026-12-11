// Pruebas E2E de los tres conceptos (Playwright). Uso: node conceptos.e2e.mjs [puerto]
import { createRequire } from "module"; const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const port = process.argv[2] || 8130, base = `http://localhost:${port}/`;
let ok = 0, ko = 0; const chk = (c, m) => { c ? ok++ : (ko++, console.log("✗", m)); };
const b = await chromium.launch();
for (const [id, vp] of [["norte", [390, 844]], ["ruta", [390, 844]], ["mercado", [390, 844]], ["mezcla", [390, 844]], ["norte", [1440, 900]], ["ruta", [1440, 900]], ["mercado", [1440, 900]], ["mezcla", [1440, 900]]]) {
  const tag = `${id}@${vp[0]}`, p = await b.newPage({ viewport: { width: vp[0], height: vp[1] } }), errs = [], ext = [];
  p.on("console", m => { if (["error", "warning"].includes(m.type())) errs.push(m.text()); }); p.on("pageerror", e => errs.push(e.message));
  p.on("request", r => { if (!r.url().startsWith(base) && !r.url().startsWith("data:")) ext.push(r.url()); });
  const go = q => p.goto(`${base}${id}/index.html?bar=0${q || ""}`).then(() => p.waitForTimeout(250));
  await go(); chk(await p.locator('[data-act="open"]').count() >= 9, `${tag}: 9 locales`);
  chk(await p.locator(".ph-cap").count() > 0, `${tag}: foto ilustrativa etiquetada`);
  chk(await p.locator('nav.nav button').count() === 4, `${tag}: 4 destinos de navegación`);
  chk(await p.locator(".mapsim").count() === 1, `${tag}: mapa etiquetado como simulado`);
  // filtros
  await p.locator('[data-act="filters"]:visible').first().click(); await p.waitForTimeout(500);
  chk(await p.locator("#filters[data-open=true]").count() === 1, `${tag}: abre filtros`);
  await p.locator('#filters [data-act="set-trust"][data-v="verified"]').click(); await p.waitForTimeout(100);
  chk((await p.locator(".modal footer .solid").innerText()).includes("3"), `${tag}: filtro verificados = 3`);
  await p.locator('#filters [data-act="close-filters"]').last().click(); await p.waitForTimeout(500);
  // ficha
  await go("&screen=detail&id=r3"); const t = await p.locator("main").innerText();
  chk(/Trattoria Muestra/.test(t) && /Verificad/.test(t) && /Protocolo/i.test(t), `${tag}: ficha con seguridad/verificación`);
  chk(/contaminación|Contaminación|cruzad/i.test(t) || /Evidenc/i.test(t), `${tag}: ficha con evidencias`);
  chk(/Foto ilustrativa/.test(t), `${tag}: ficha foto ilustrativa`);
  await go("&screen=detail&id=r5"); chk(/Sin foto/.test(await p.locator("main").innerText()), `${tag}: estado sin foto (r5)`);
  await go("&screen=detail&id=r7"); chk(await p.locator(".warnrow").count() > 0, `${tag}: aviso de precaución (r7)`);
  // estados e idiomas
  for (const m of ["loading", "empty", "error"]) { await go("&mode=" + m); chk(await p.locator(m === "loading" ? ".skel" : ".state").count() > 0, `${tag}: estado ${m}`); }
  for (const l of ["ca", "en", "fr"]) { await go("&lang=" + l); chk(await p.locator("html").getAttribute("lang") === l, `${tag}: idioma ${l}`); }
  for (const sc of ["favorites", "propose", "report", "profile", "login", "register", "onboarding", "admin"]) { await go("&screen=" + sc); chk(await p.locator(".page").count() === 1, `${tag}: pantalla ${sc}`); }
  await go("&screen=register"); chk(await p.locator(".dtag").count() === 1, `${tag}: register marcado como propuesta`);
  chk(errs.length === 0, `${tag}: sin errores de consola ${errs.join("|")}`); chk(ext.length === 0, `${tag}: sin peticiones externas ${ext.join("|")}`);
  await p.close();
}
await b.close(); console.log(`${ok} OK · ${ko} fallos`); process.exit(ko ? 1 : 0);
