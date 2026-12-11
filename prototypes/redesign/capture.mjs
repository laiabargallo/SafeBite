// Genera capturas (móvil 390×844, escritorio 1440×900) de las tres propuestas y composiciones comparativas.
// Uso: python3 -m http.server 8123 (en esta carpeta) y luego: node capture.mjs [puerto]
import { createRequire } from "module"; import fs from "fs"; import path from "path"; import { fileURLToPath } from "url";
const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const dir = path.dirname(fileURLToPath(import.meta.url)), out = path.join(dir, "captures"), port = process.argv[2] || "8123";
fs.mkdirSync(out, { recursive: true });
const SHOTS = [["explorar", "", "Explorar"], ["mapa", "view=map", "Vista mapa"], ["ficha", "screen=detail", "Ficha"], ["filtros", "filters=1", "Filtros"], ["cargando", "mode=loading", "Cargando"], ["vacio", "mode=empty", "Sin resultados"], ["error", "mode=error", "Error"], ["favoritos", "screen=favorites", "Favoritos"], ["proponer", "screen=propose", "Proponer"], ["perfil", "screen=profile", "Perfil"], ["login", "screen=login", "Login"], ["onboarding", "screen=onboarding", "Onboarding"], ["admin", "screen=admin", "Admin"]];
const b = await chromium.launch();
for (const [dev, w, h] of [["movil", 390, 844], ["escritorio", 1440, 900]]) for (const p of ["a", "b", "c"]) for (const [n, q] of SHOTS) {
  const pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await pg.goto(`http://localhost:${port}/${p}/index.html?bar=0&${q}`); await pg.waitForTimeout(350);
  await pg.screenshot({ path: path.join(out, `${p}-${dev}-${n}.png`) }); await pg.close();
}
await b.close();
// composiciones comparativas (3 propuestas lado a lado) con Playwright + HTML, sin dependencias extra
const comp = async (dev, w, h, scale, names, file) => {
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 10, height: 10 } });
  const cell = (p, n) => `<figure><img src="data:image/png;base64,${fs.readFileSync(path.join(out, `${p}-${dev}-${n}.png`)).toString('base64')}" style="width:${w * scale}px"><figcaption>${p.toUpperCase()}</figcaption></figure>`;
  const rows = names.map(([n, label]) => `<h3>${label}</h3><div class="r">${["a", "b", "c"].map(p => cell(p, n)).join("")}</div>`).join("");
  await pg.setContent(`<style>body{margin:0;padding:24px;background:#FCF9F4;font:14px Inter,sans-serif;color:#292E2C}h3{margin:18px 0 8px}.r{display:flex;gap:20px}figure{margin:0}img{display:block;border-radius:14px;box-shadow:0 0 0 1px #E8DFD1}figcaption{font-weight:700;margin-top:6px}</style><h2>SafeBite · comparativa ${dev} (A Minimalista y cálida · B Moderna y tecnológica · C Premium y gastronómica) — mockups con datos simulados</h2>${rows}`);
  await pg.waitForTimeout(400); await pg.setViewportSize({ width: Math.ceil(3 * w * scale + 88), height: 800 });
  await pg.screenshot({ path: path.join(out, file), fullPage: true }); await br.close();
};
await comp("movil", 390, 844, 0.62, [["explorar", "Explorar (lista + mapa)"], ["mapa", "Vista mapa"], ["ficha", "Ficha del local"], ["filtros", "Filtros avanzados"]], "comparativa-movil.png");
await comp("escritorio", 1440, 900, 0.34, [["explorar", "Explorar"], ["ficha", "Ficha"], ["filtros", "Filtros"]], "comparativa-escritorio.png");
console.log("capturas en", out);
