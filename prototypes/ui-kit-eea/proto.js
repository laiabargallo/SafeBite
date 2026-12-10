// Prototipo independiente de Places UI Kit para SafeBite (EEA). NO es la app: no comparte código ni claves con ella.
// Solo usa API PÚBLICA documentada: elementos gmp-*, sus atributos/propiedades y eventos (gmp-load, gmp-select, gmp-error),
// la Performance API del navegador para contar peticiones y el DOM «ligero» de la página. Nada de Shadow DOM, scraping ni endpoints privados.
import { Budget, CITIES, COMBOS, Diagnostics, EXTRA_TERMS, TERMS, TERM_LANG, boundsAttr, hiddenCandidates, rankByCount, reconcile, splitByCount, cellText, compareCombo, estimateTermExperiment, overlap, redact, seedVerified, summarizeMatrix, toCSV } from "./lib.js";

const $ = id => document.getElementById(id);
const MOCK = new URLSearchParams(location.search).has("mock");
const diag = new Diagnostics();
let budget = new Budget(40);
const state = { loaded: false, city: "tarragona", places: [], selected: null, prevDetails: null, term: TERMS[0], markers: new Map(), verified: {}, matrix: {}, lastIds: {} };
let searchEl = null, mapEl = null, lib = {};
const LS = "sbproto.verified";

// ------------------------------------------------------------------ utilidades
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Términos marcados en el panel (los 8 pedidos por defecto; los extras ca/en solo si se activan). */
function selTerms() {
  const on = [...document.querySelectorAll("#termChecks input:checked")].map(i => i.value);
  return on.filter(t => TERMS.includes(t) || $("extraTerms").checked);
}
function el(tag, attrs = {}, kids = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === false || v == null) continue; e.setAttribute(k, v === true ? "" : String(v)); }
  e.append(...kids); return e;
}
const setStatus = t => { $("status").textContent = redact(t); };
function paintBudget() {
  const b = $("budgetBox"); b.textContent = `presupuesto ${budget.spent}/${budget.max}`;
  b.classList.toggle("low", budget.remaining <= Math.max(3, budget.max * 0.15));
}
/** Atributos/propiedades que, al cambiar, PUEDEN provocar una petición nueva: cuentan en el presupuesto. */
const REQ_ATTRS = new Set(["text-query", "query", "max-result-count", "location-bias", "location-restriction", "place", "places", "rank-preference", "included-type"]);
function setAttr(node, name, value, { free = false } = {}) {
  if (REQ_ATTRS.has(name) && !free) { budget.spend(1, `${node.localName}[${name}]`); paintBudget(); }
  node.setAttribute(name, String(value));
  diag.update(node.localName, name, value);
}
/** Crea un componente facturable de nivel superior y gasta 1 del presupuesto. */
function spawn(tag, attrs, label) {
  budget.spend(1, label || tag); paintBudget();
  return el(tag, attrs);
}

// ------------------------------------------------------------------ observadores (sólo DOM público de ESTA página)
/** Solo componentes del UI Kit: el mapa y los marcadores son Maps JavaScript API (se facturan aparte). */
const NOT_UIKIT = new Set(["gmp-map", "gmp-advanced-marker", "gmp-mock-marker"]);
const TOP = new Set(["gmp-advanced-place-search", "gmp-advanced-place-list", "gmp-advanced-place-details", "gmp-advanced-place-details-compact", "gmp-place-search", "gmp-place-details", "gmp-place-details-compact", "gmp-basic-place-autocomplete", "gmp-place-autocomplete"]);
const isUiKit = n => n.localName?.startsWith("gmp-") && !NOT_UIKIT.has(n.localName);
const countEl = n => diag.instantiate(n.localName, !TOP.has(n.localName));
let diagTimer = 0;
function scheduleDiag() { if (!diagTimer) diagTimer = setTimeout(() => { diagTimer = 0; renderDiag(); }, 250); }
function observe() {
  new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType !== 1 || n.closest?.("#diagHost, #termsHost, .mockwm")) continue;
      if (isUiKit(n)) countEl(n);
      n.querySelectorAll?.("*").forEach(c => { if (isUiKit(c)) countEl(c); });
    }
    scheduleDiag(); // diferido: renderDiag toca el DOM y no debe re-disparar este observador en bucle
  }).observe(document.body, { childList: true, subtree: true });
  if ("PerformanceObserver" in window) {
    try {
      new PerformanceObserver(list => { for (const e of list.getEntries()) diag.recordNet(e.name); }).observe({ type: "resource", buffered: false });
    } catch { /* navegador sin soporte: el contador de red quedará a 0 y se indicará */ }
  }
  window.__sbDiag = diag; // lo usa el modo simulado
}

// ------------------------------------------------------------------ carga de Google Maps
async function loadMaps() {
  if (!MOCK && !$("authorize").checked) return setStatus("Falta marcar la autorización.");
  const key = $("key").value.trim();
  if (!MOCK && !/^[A-Za-z0-9_-]{20,}$/.test(key)) return setStatus("La clave no tiene el formato esperado.");
  budget = new Budget(Number($("budgetMax").value) || 40);
  try { budget.spend(1, "carga del mapa (Dynamic Maps)"); } catch (e) { return setStatus(e.message); }
  paintBudget();
  const before = diag.snapshot();
  $("btnLoad").disabled = true; setStatus("Cargando…");
  try {
    if (MOCK) await import("./mock-google.js");
    else await new Promise((res, rej) => {
      window.__gmReady = res;
      const s = document.createElement("script");
      s.async = true; s.onerror = () => rej(new Error("No se pudo cargar la API de Google Maps (¿clave, referente o red?)."));
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&libraries=maps,places,marker&loading=async&callback=__gmReady`;
      document.head.append(s);
    });
    await window.google.maps.importLibrary("maps");
    lib.places = await window.google.maps.importLibrary("places");
    lib.marker = await window.google.maps.importLibrary("marker");
    await Promise.all(["gmp-map", "gmp-advanced-place-search", "gmp-advanced-place-list", "gmp-advanced-place-details"].map(t => customElements.whenDefined(t)));
  } catch (e) { $("btnLoad").disabled = false; return setStatus(`Error: ${e.message}`); }
  mapEl = $("map");
  diag.instantiate("map-load (Dynamic Maps)");
  state.loaded = true;
  $("mapHint").classList.add("hidden");
  $("modeBadge").textContent = MOCK ? "MODO SIMULADO" : "REAL"; $("modeBadge").className = "badge " + (MOCK ? "mock" : "real");
  ["btnSearch", "btnList", "btnFull", "btnEnv", "btnDoc", "btnScan", "btnBattery", "btnTerms", "btnCompare", "btnSeed"].forEach(i => { $(i).disabled = false; });
  mapEl.innerMap?.setOptions?.({ clickableIcons: false, mapTypeControl: false, streetViewControl: false });
  mapEl.innerMap?.addListener?.("idle", () => { diag.events.push({ t: "map-idle" }); renderDiag(); });
  setStatus("Mapa cargado.");
  await sleep(300);
  diag.recordAction("Cargar el mapa", diagDelta(before), "Dynamic Maps: se factura aparte del UI Kit (1 carga).");
  renderDiag();
}
const diagDelta = before => diag.constructor.delta(before, diag.snapshot());

// ------------------------------------------------------------------ construcción de plantillas / componentes
function itemTemplate(term) {
  const t = el("template", { slot: "details-item" });
  const q = term ? { query: term } : {};
  t.content.append(
    el("gmp-place-name"), el("gmp-place-rating"), el("gmp-place-address"),
    el("gmp-place-media", { "lightbox-preferred": true, ...q }),
    el("gmp-place-reviews", { ...q, "rank-preference": "newest" }),
  );
  return t;
}
function effectiveQuery(term, mode) { return mode === "termq" ? `restaurantes ${term}` : "restaurantes"; }
function viewportBounds() {
  const b = mapEl?.innerMap?.getBounds?.();
  if (!b) return null;
  const ne = b.getNorthEast(), sw = b.getSouthWest();
  return boundsAttr({ south: sw.lat(), west: sw.lng(), north: ne.lat(), east: ne.lng() });
}
function buildSearch({ term, n, mode, viewport }) {
  const s = spawn("gmp-advanced-place-search", { selectable: true, "truncation-preferred": true }, "Advanced Place Search");
  const loc = viewport ? viewportBounds() : null;
  const c = state.city && CITIES[state.city];
  const r = el("gmp-place-text-search-request", {
    "text-query": effectiveQuery(term, mode), "max-result-count": n, "included-type": "restaurant",
    ...(loc ? { "location-restriction": loc } : c ? { "location-bias": `${c.lat},${c.lng}` } : {}),
  });
  s.append(r, itemTemplate(mode === "generic" ? term : ""), el("gmp-place-attribution", { "light-scheme-color": "gray", "dark-scheme-color": "white" }));
  s.addEventListener("gmp-load", () => { diag.load(); onSearchLoad(s); });
  s.addEventListener("gmp-error", e => { diag.error(JSON.stringify(e.detail ?? e.type)); setStatus("gmp-error en la búsqueda (ver Diagnóstico)."); });
  s.addEventListener("gmp-select", e => { if (e.place) selectPlace(e.place, "lista"); });
  return s;
}
function mountSearch(s) {
  const host = $("resultsHost");
  host.replaceChildren(s); searchEl = s;
}
function readOpts() {
  return { term: $("term").value, n: Number($("count").value), mode: $("mode").value, viewport: $("viewport").checked };
}

// ------------------------------------------------------------------ resultados y marcadores sincronizados
async function onSearchLoad(s) {
  const places = (s.places || []).filter(p => p?.id);
  state.places = places;
  $("resultsInfo").textContent = `${places.length} resultados (propiedad pública «places»).`;
  const { AdvancedMarkerElement } = lib.marker;
  for (const m of state.markers.values()) m.map = null;
  state.markers.clear();
  const bounds = new window.google.maps.LatLngBounds();
  places.forEach((p, i) => {
    if (!p.location) return;
    const lv = state.verified[p.id]?.level || "";
    const pin = el("div", { class: `pin ${lv}` }, [el("div")]); pin.firstChild.replaceWith(el("span", {}, [String(i + 1)]));
    const m = new AdvancedMarkerElement({ map: mapEl.innerMap, position: p.location, content: pin, gmpClickable: true, title: `Resultado ${i + 1}` });
    m.addEventListener("gmp-click", () => selectPlace(p, "marcador"));
    state.markers.set(p.id, m); bounds.extend(p.location);
  });
  if (places.length && state.fit !== false) mapEl.innerMap.fitBounds(bounds);
  state.fit = true;
  renderDiag(); renderSeedInfo();
}
function highlight(id) {
  for (const [k, m] of state.markers) m.content?.classList.toggle("sel", k === id);
}
async function selectPlace(place, from, { record = true } = {}) {
  state.prevDetails = state.selected; state.selected = place;
  highlight(place.id);
  const before = diag.snapshot();
  try { await showDetails(place); } catch (e) { return setStatus(e.message); }
  setTab("details");
  await sleep(200);
  if (record) diag.recordAction(`Abrir ficha (desde ${from})`, diagDelta(before));
  renderDiag();
}
let detailsEl = null, detailsReq = null;
async function showDetails(place) {
  const term = $("term").value;
  const sb = state.verified[place.id];
  $("sbCard").replaceChildren(sbCard(place, sb));
  if (detailsEl && detailsReq) { // reutiliza el mismo componente y solo cambia la petición (se mide como «actualización»)
    detailsReq.place = place; budget.spend(1, "details[place]"); paintBudget(); diag.update("gmp-place-details-place-request", "place", place.id);
    return;
  }
  budget.spend(1, "Advanced Place Details"); paintBudget();
  detailsEl = el("gmp-advanced-place-details");
  detailsReq = el("gmp-place-details-place-request");
  detailsEl.append(detailsReq,
    el("gmp-place-name"), el("gmp-place-rating"), el("gmp-place-address"), el("gmp-place-open-now-status"),
    el("gmp-place-media", { "lightbox-preferred": true, query: term }),
    el("gmp-place-review-summary"),
    el("gmp-place-reviews", { query: term, "rank-preference": "newest" }),
    el("gmp-place-attribution", { "light-scheme-color": "gray", "dark-scheme-color": "white" }));
  detailsEl.addEventListener("gmp-load", () => diag.load());
  detailsEl.addEventListener("gmp-error", e => diag.error(JSON.stringify(e.detail ?? e.type)));
  $("detailsHost").replaceChildren(detailsEl);
  detailsReq.place = place;
}
function sbCard(place, sb) {
  const d = el("div", { class: `sbcard ${sb?.level || ""}` });
  d.append(el("span", { class: "tag" }, ["DATO DE PRUEBA · SafeBite"]));
  d.append(el("div", {}, [sb ? `${sb.label}` : "Sin verificación de prueba para este local."]));
  if (sb) d.append(el("div", { class: "small" }, [sb.note + " No es una verificación real."]));
  d.append(el("div", { class: "small" }, ["Lo que dibuja Google está en los componentes de debajo; esto es contenido propio, separado visualmente."]));
  return d;
}

// ------------------------------------------------------------------ acciones
async function doSearch({ recreate = true, quiet = false } = {}) {
  const o = readOpts();
  if (!recreate && searchEl) {
    const r = searchEl.querySelector("gmp-place-text-search-request");
    setAttr(r, "text-query", effectiveQuery(o.term, o.mode));
    setAttr(r, "max-result-count", o.n);
    return;
  }
  mountSearch(buildSearch(o));
  setTab("results");
  if (!quiet) setStatus(`Búsqueda «${effectiveQuery(o.term, o.mode)}» (${o.n}).`);
  await waitFor(searchEl, "gmp-load", 6000);
}
const consoleMsgs = [];
for (const k of ["warn", "error"]) { const orig = console[k].bind(console); console[k] = (...a) => { try { const m = redact(a.map(x => typeof x === "string" ? x : (x && x.message) || "").join(" ")).slice(0, 200); if (m && consoleMsgs.length < 30 && !consoleMsgs.includes(m)) consoleMsgs.push(m); } catch { /* nada */ } orig(...a); }; }
window.__sbConsole = consoleMsgs;
function waitFor(node, ev, ms) {
  return new Promise(res => {
    const t = setTimeout(() => { node.removeEventListener(ev, h); res(false); }, ms);
    function h() { clearTimeout(t); res(true); }
    node.addEventListener(ev, h, { once: true });
  });
}
async function goCity(key) {
  const c = CITIES[key]; if (!c) return;
  state.city = key;
  document.querySelectorAll("#cities button").forEach(b => b.classList.toggle("on", b.dataset.city === key));
  if (state.loaded) { state.fit = false; mapEl.innerMap.setCenter({ lat: c.lat, lng: c.lng }); mapEl.innerMap.setZoom(c.zoom); await sleep(250); }
  else mapEl.setAttribute("center", `${c.lat},${c.lng}`);
}
function loadVerified() { try { state.verified = JSON.parse(localStorage.getItem(LS) || "{}"); } catch { state.verified = {}; } }
function saveVerified() { localStorage.setItem(LS, JSON.stringify(state.verified)); }
function renderSeedInfo() {
  const n = Object.keys(state.verified).length;
  $("seedInfo").textContent = n ? `${n} locales con verificación de PRUEBA (solo en este navegador).` : "Sin datos de prueba.";
}
function seed() {
  const ids = state.places.map(p => p.id);
  if (!ids.length) return setStatus("Primero haz una búsqueda para tener resultados.");
  state.verified = { ...state.verified, ...seedVerified(ids) }; saveVerified(); renderSeedInfo();
  for (const [id, m] of state.markers) m.content.className = `pin ${state.verified[id]?.level || ""}`;
}
function showList() {
  const ids = Object.keys(state.verified);
  if (!ids.length) return setStatus("No hay locales de prueba: usa «Sembrar con los primeros resultados».");
  const term = $("term").value;
  const l = spawn("gmp-advanced-place-list", { places: ids.map(i => `places/${i}`).join(" "), selectable: true }, "Advanced Place List");
  l.append(itemTemplate(term), el("gmp-place-attribution", { "light-scheme-color": "gray", "dark-scheme-color": "white" }));
  l.addEventListener("gmp-load", () => diag.load());
  l.addEventListener("gmp-error", e => diag.error(JSON.stringify(e.detail ?? e.type)));
  l.addEventListener("gmp-select", e => { if (e.place) selectPlace(e.place, "lista SafeBite"); });
  $("listHost").replaceChildren(l); setTab("list");
}

// ---- Batería de acciones (facturación) -------------------------------------------------------------------------------
const confirmRun = (title, est) => MOCK || state.auto || window.confirm(`${title}\n\nUnidades de riesgo previstas (máx.): ${est}\nQuedan en el presupuesto: ${budget.remaining}\n\nLas peticiones son REALES. ¿Continuar?`);
async function battery() {
  const steps = [
    ["Buscar una zona (5 restaurantes)", async () => { $("count").value = "5"; await doSearch(); }, 1],
    ["Mostrar 10 restaurantes (mismo elemento)", async () => { $("count").value = "10"; await doSearch({ recreate: false }); await sleep(1500); }, 1],
    ["Mostrar 20 restaurantes (mismo elemento)", async () => { $("count").value = "20"; await doSearch({ recreate: false }); await sleep(1500); }, 1],
    ["Cambiar el filtro de reseñas (recrea la plantilla)", async () => { $("term").value = "celiac"; await doSearch(); }, 1],
    ["Abrir la ficha del primer restaurante", async () => { if (state.places[0]) await selectPlace(state.places[0], "batería", { record: false }); }, 1],
    ["Cambiar de ciudad (Reus) y buscar", async () => { await goCity("reus"); await doSearch(); }, 1],
    ["Repetir la búsqueda (mismo elemento, mismos atributos)", async () => { await doSearch({ recreate: false }); await sleep(1500); }, 1],
    ["Repetir la búsqueda (recreando el elemento)", async () => { await doSearch(); }, 1],
    ["Mover el mapa (sin buscar)", async () => { const c = mapEl.innerMap.getCenter(); mapEl.innerMap.setCenter({ lat: c.lat() + 0.01, lng: c.lng() + 0.01 }); await sleep(800); }, 0],
    ["Volver a una ficha anterior", async () => { if (state.prevDetails) await selectPlace(state.prevDetails, "batería (volver)", { record: false }); }, 1],
  ];
  const est = steps.reduce((a, s) => a + s[2], 0);
  if (!budget.canSpend(est)) return setStatus(`Presupuesto insuficiente: la batería necesita hasta ${est} y quedan ${budget.remaining}. Sube el tope y recarga.`);
  if (!confirmRun("Batería de acciones", est)) return;
  for (const [name, fn] of steps) {
    const before = diag.snapshot();
    try { await fn(); } catch (e) { diag.recordAction(name, diagDelta(before), `ERROR: ${redact(e.message)}`); break; }
    await sleep(600);
    diag.recordAction(name, diagDelta(before), name.includes("Mover") ? "Sin búsqueda nueva." : "");
    renderDiag();
  }
  setTab("diag");
}

// ---- Experimento de términos -----------------------------------------------------------------------------------------
async function termsExperiment() {
  const places = Number($("expPlaces").value), combos = $("expCombos").checked ? COMBOS : [];
  const terms = selTerms();
  if (!terms.length) return setStatus("Marca al menos un término.");
  const est = estimateTermExperiment({ places, terms: terms.length, combos: combos.length });
  const need = est.worstCase;
  if (!budget.canSpend(need)) return setStatus(`El experimento necesita hasta ${need} unidades y quedan ${budget.remaining}. Sube el tope (recargando) o reduce locales/combinaciones.`);
  if (!confirmRun(`Experimento de términos: ${places} locales × ${terms.length + combos.length} términos (peor caso ${need}, mejor caso ${est.bestCase})`, need)) return;
  $("count").value = "5"; $("mode").value = "generic";
  await doSearch({ quiet: true });
  const ids = state.places.slice(0, places);
  const lab = $("labHost"); lab.replaceChildren();
  state.matrix = {}; state.matrixTerms = terms; state.labInfo = { perItemProbe: probeListItems() };
  setTab("terms");
  for (const p of ids) {
    budget.spend(1, "Advanced Place Details (laboratorio)"); paintBudget();
    const det = el("gmp-advanced-place-details"), req = el("gmp-place-details-place-request");
    const rev = el("gmp-place-reviews"), med = el("gmp-place-media");
    det.append(req, el("gmp-place-name"), med, rev, el("gmp-place-attribution"));
    lab.append(el("div", { class: "labitem" }, [det]));
    rev.setAttribute("query", terms[0]); med.setAttribute("query", terms[0]); // propiedades avanzadas: tras conectar
    try { lab.lastElementChild.scrollIntoView({ block: "center" }); } catch { /* sin efecto */ }
    req.place = p;
    state.matrix[p.id] = {};
    for (const t of [...terms, ...combos]) {
      if (t !== terms[0]) setAttr(rev, "query", t);
      setAttr(med, "query", t, { free: true });
      const ok = await waitFor(rev, "gmp-load", 5500);
      if (ok) await sleep(400);
      let c; try { c = rev.searchReviewsCount; } catch { c = undefined; }
      state.matrix[p.id][t] = ok && typeof c === "number" ? c : null; // null = sin gmp-load: el 0 por defecto no cuenta como dato
      state.matrix[p.id][`${t}|media`] = (() => { try { return med.searchMediaCount; } catch { return undefined; } })();
      await sleep(120);
    }
    renderTerms();
  }
  diag.recordAction("Experimento de términos", { children: 0, inst: ids.length + 1, updates: 0, loads: 0, errors: 0, net: {}, netTotal: 0 }, "Ver pestaña Términos.");
  renderTerms(); renderDiag();
}
/** ¿Hay forma PÚBLICA de leer recuentos por ítem de una lista? Solo se comprueba lo documentado: eventos que burbujean y propiedades. */
function probeListItems() {
  const probe = { listHasCountProp: false, itemLoadEventsSeen: 0, note: "" };
  const s = searchEl; if (!s) return probe;
  probe.listHasCountProp = "searchReviewsCount" in s;
  const h = e => { if (e.target !== s) probe.itemLoadEventsSeen++; };
  s.addEventListener("gmp-load", h, true);
  probe.note = "gmp-load no burbujea (documentado): los elementos internos de la lista no notifican a la página.";
  return probe;
}
async function compareQueries() {
  const terms = selTerms(), n = 10, need = 1 + terms.length;
  if (!terms.length) return setStatus("Marca al menos un término.");
  if (!budget.canSpend(need)) return setStatus(`Necesita ${need} y quedan ${budget.remaining}.`);
  if (!confirmRun(`Comparar consultas A (genérica, 1 vez) y B («restaurantes <término>», ${terms.length})`, need)) return;
  $("count").value = String(n);
  $("mode").value = "generic"; $("term").value = terms[0]; await doSearch({ quiet: true });
  const a = state.places.map(p => p.id);
  state.lastA = state.places.slice();
  state.compareIds = {};
  const rows = [];
  for (const t of terms) {
    $("term").value = t; $("mode").value = "termq"; await doSearch({ quiet: true });
    const b = state.places.map(p => p.id);
    state.compareIds[t] = { A: a, B: b };
    rows.push({ term: t, lang: TERM_LANG[t] || "", A: a.length, B: b.length, solape: Math.round(overlap(a, b) * 100) + " %" });
  }
  state.compare = rows; $("mode").value = "generic"; state.places = state.lastA; // el escaneo parte siempre de la consulta A
  renderTerms(); setTab("terms");
}

// ---- Escaneo automático: recuento por local SIN abrir fichas a mano --------------------------------------------------
// Para cada local de la búsqueda A se crea un Advanced Place Details (1 evento Pro por local según la hipótesis (a)) con un
// gmp-place-reviews[query] y se lee searchReviewsCount tras gmp-load. Después se puede mostrar solo coincidencias y ordenar por recuento
// pasando los ids a un Advanced Place List. Todo con API documentada; el uso comercial lo debe confirmar Google.
async function scan() {
  const n = Number($("scanN").value), term = $("term").value;
  if (!state.places.length) return setStatus("Primero haz una búsqueda (modo A recomendado).");
  const ids = state.places.slice(0, n), need = ids.length + 2;
  if (!budget.canSpend(need)) return setStatus(`El escaneo necesita hasta ${need} y quedan ${budget.remaining}.`);
  if (!confirmRun(`Escaneo automático de ${ids.length} locales con el término «${term}» (+1 lista de comprobación)`, need)) return;
  const before = diag.snapshot();
  const lab = $("scanLab"); lab.replaceChildren(); setTab("scan");
  const counts = {}, loadSeen = {}, info = {}, t0 = performance.now();
  for (let i = 0; i < ids.length; i += 2) { // de 2 en 2: los elementos deben estar VISIBLES (no recortados) para que los hijos carguen
    await Promise.all(ids.slice(i, i + 2).map(async pl => {
      budget.spend(1, "Advanced Place Details (escaneo)"); paintBudget();
      const det = el("gmp-advanced-place-details"), req = el("gmp-place-details-place-request"), rev = el("gmp-place-reviews");
      det.append(req, el("gmp-place-name"), rev, el("gmp-place-attribution"));
      const item = el("div", { class: "labitem" }, [det]);
      lab.append(item);
      // `query` es una propiedad avanzada: se fija DESPUÉS de que el hijo esté dentro del Advanced Place Details ya conectado al documento.
      rev.setAttribute("query", term);
      try { item.scrollIntoView({ block: "center" }); } catch { /* sin efecto */ }
      const tItem = performance.now(), errs = [];
      for (const n of [det, rev]) n.addEventListener("gmp-error", e => errs.push(redact(JSON.stringify(e.detail ?? e.type)).slice(0, 120)));
      // Según la documentación, el recuento se lee en el gmp-load del PROPIO gmp-place-reviews (el del contenedor puede llegar antes).
      const detLoad = waitFor(det, "gmp-load", 8000).then(v => (info[pl.id] = { ...(info[pl.id] || {}), detMs: v ? Math.round(performance.now() - tItem) : null }));
      const loaded = waitFor(rev, "gmp-load", 8000);
      req.place = pl;
      const ok = await loaded;
      await Promise.race([detLoad.catch(() => 0), sleep(300)]); // no esperar al contenedor si no emite gmp-load
      info[pl.id] = { ...(info[pl.id] || {}), ms: Math.round(performance.now() - tItem), errs, hidden: document.hidden };
      let c0; try { c0 = rev.searchReviewsCount; } catch { c0 = undefined; }
      if (ok) await sleep(2500); // relectura tardía: ¿cambia el valor tras la carga?
      info[pl.id].first = c0;
      let c; try { c = rev.searchReviewsCount; } catch { c = undefined; }
      // Sin evento gmp-load el valor puede ser el 0 por defecto: no se acepta como dato.
      counts[pl.id] = ok && typeof c === "number" ? c : null;
      loadSeen[pl.id] = ok;
      item.remove(); // libera espacio para el siguiente lote
    }));
  }
  state.scan = { term, ids: ids.map(p => p.id), counts, loadSeen, info, ms: Math.round(performance.now() - t0) };
  styleMarkers();
  diag.recordAction(`Escaneo automático (${ids.length} locales, «${term}»)`, diagDelta(before), `${state.scan.ms} ms`);
  renderScan(); renderDiag();
  return JSON.parse(JSON.stringify(state.scan));
}

/** PRUEBA COMPLETA: una sola confirmación; lanza la secuencia de control y deja un informe de texto sin claves. */
const FULL_PLAN = [["A", "pizza"], ["A", "gluten"], ["B", "gluten"]];
async function fullTest() {
  const need = 38;
  if (!state.places || !state.loaded) return setStatus("Carga primero Google Maps.");
  if (!budget.canSpend(need)) return setStatus(`La prueba completa necesita hasta ${need} unidades y quedan ${budget.remaining}. Recarga la página con un tope de 60.`);
  const ok = MOCK || window.confirm(`PRUEBA COMPLETA (Tarragona)\n\n1) búsqueda A «restaurantes» (10)\n2) escaneo de 10 locales con el término de control «pizza»\n3) escaneo con «gluten»\n4) búsqueda B «restaurantes sin gluten» (10) y escaneo con «gluten»\n\nUnidades de riesgo previstas (máx.): ${need}\nQuedan: ${budget.remaining}\nCuota diaria de Google: comprueba que te quedan al menos ~45.\nTarda 1–2 minutos: NO cambies de pestaña ni de ventana.\n\nLas peticiones son REALES. ¿Continuar?`);
  if (!ok) return;
  state.auto = true; const box = $("fullBox"), t0 = performance.now(), out = [];
  const log = t => { box.innerHTML = `<p class="small" role="status">${esc(t)}</p>`; };
  try {
    $("btnFull").disabled = true; setTab("scan");
    await goCity("tarragona");
    $("viewport").checked = true; $("count").value = "10"; $("scanN").value = "10";
    for (const [mode, term] of FULL_PLAN) {
      const key = `${mode}|${term}`;
      if (mode === "A" && !out.some(o => o.mode === "A")) {
        log("Buscando (A)…"); $("mode").value = "generic"; $("term").value = term; await doSearch({ quiet: true }); await sleep(1200);
      }
      if (mode === "B" && !out.some(o => o.mode === "B")) {
        log("Buscando (B «sin gluten»)…"); $("mode").value = "termq"; $("term").value = "sin gluten"; await doSearch({ quiet: true }); await sleep(1200);
      }
      if (!state.places.length) { out.push({ mode, term, err: "la búsqueda no devolvió locales" }); break; }
      log(`Escaneando ${key}… (1–2 min; no cambies de pestaña)`);
      $("term").value = term;
      const sc = await scan();
      if (!sc) { out.push({ mode, term, err: "escaneo cancelado" }); break; }
      out.push({ mode, term, sc });
      const withLoad = sc.ids.filter(id => sc.loadSeen[id]).length;
      if (!withLoad) { out.push({ mode, term, err: "ningún gmp-load de ressenyes: se detiene para no gastar cuota" }); break; }
    }
  } catch (e) { out.push({ err: `excepción: ${redact(String(e && e.message || e)).slice(0, 160)}` }); }
  finally { state.auto = false; $("btnFull").disabled = false; }
  const snap = diag.snapshot();
  const L = [`INFORME PRUEBA COMPLETA · ${MOCK ? "SIMULADO" : "GOOGLE REAL"} · ${Math.round((performance.now() - t0) / 1000)} s · presupuesto ${budget.spent}/${budget.max}`];
  for (const o of out) {
    if (o.err) { L.push(`!! ${o.mode || ""} ${o.term || ""}: ${o.err}`); continue; }
    const sc = o.sc, nums = sc.ids.filter(id => typeof sc.counts[id] === "number"), pos = nums.filter(id => sc.counts[id] > 0);
    L.push(`\n[${o.mode === "A" ? "A «restaurantes»" : "B «restaurantes sin gluten»"}] término «${o.term}» · ${sc.ids.length} locales · ${sc.ms} ms · con número: ${nums.length} · con recuento>0: ${pos.length} · n/d: ${sc.ids.length - nums.length}`);
    sc.ids.forEach((id, i) => { const f = sc.info?.[id] || {}; L.push(`  #${i + 1} ${id.slice(0, 10)} · recuento ${sc.counts[id] ?? "n/d"} (1.ª lectura ${f.first ?? "-"}) · load reviews ${sc.loadSeen[id] ? f.ms + " ms" : "NO"} · load contenedor ${f.detMs ?? "NO"}${f.errs?.length ? " · error " + f.errs[0] : ""}${f.hidden ? " · pestaña oculta" : ""}`); });
  }
  L.push(`\nDiagnóstico: instanciaciones ${snap.instTotal}, hijos ${snap.children ?? "-"}, errores ${snap.errors ?? "-"}`);
  L.push(`Avisos de consola: ${consoleMsgs.length ? consoleMsgs.join(" | ") : "ninguno"}`);
  L.push("\n" + envReport());
  L.push("(El recuento no es una garantía de seguridad. Sin claves ni textos de reseñas.)");
  const txt = redact(L.join("\n"));
  box.innerHTML = `<h3>Informe</h3><textarea id="fullTxt" rows="16" readonly></textarea><div class="row"><button id="fullCopy">Copiar informe</button></div>`;
  $("fullTxt").value = txt;
  $("fullCopy").onclick = async () => { try { await navigator.clipboard.writeText(txt); setStatus("Informe copiado."); } catch { $("fullTxt").select(); setStatus("Selecciona el texto y cópialo (Ctrl+C)."); } };
  renderDiag();
}

/** Comprobación de entorno SIN peticiones a Google: versión de la librería y qué elementos/propiedades existen. */
function envReport() {
  const L = [`ENTORNO (sin peticiones) · ${MOCK ? "SIMULADO" : "GOOGLE REAL"}`];
  try { L.push(`google.maps.version: ${window.google?.maps?.version ?? "no disponible"}`); } catch { L.push("google.maps.version: error"); }
  for (const t of ["gmp-map", "gmp-advanced-place-search", "gmp-advanced-place-list", "gmp-advanced-place-details", "gmp-place-reviews", "gmp-place-media", "gmp-place-name", "gmp-place-attribution", "gmp-place-details-place-request", "gmp-place-text-search-request", "gmp-basic-place-autocomplete", "gmp-place-search", "gmp-place-details", "gmp-place-details-compact"]) {
    const C = customElements.get(t); const pr = C?.prototype;
    L.push(`  ${t}: ${C ? "definido" : "NO definido"}${C && /reviews|media/.test(t) ? ` · tiene query: ${pr && "query" in pr} · searchReviewsCount: ${pr && "searchReviewsCount" in pr} · searchMediaCount: ${pr && "searchMediaCount" in pr}` : ""}`);
  }
  try { const k = Object.keys(window.google?.maps?.places || {}).filter(n => /Element|UI|Advanced|Kit/i.test(n)); L.push(`google.maps.places (elementos/UI): ${k.join(", ") || "ninguno"}`); } catch { /* sin efecto */ }
  L.push(`Avisos de consola: ${consoleMsgs.length ? consoleMsgs.join(" | ") : "ninguno"}`);
  return redact(L.join("\n"));
}
function showEnv() {
  const txt = envReport(), box = $("fullBox"); setTab("scan");
  box.innerHTML = `<h3>Entorno</h3><textarea id="fullTxt" rows="14" readonly></textarea><div class="row"><button id="fullCopy">Copiar</button></div>`;
  $("fullTxt").value = txt;
  $("fullCopy").onclick = async () => { try { await navigator.clipboard.writeText(txt); setStatus("Copiado."); } catch { $("fullTxt").select(); setStatus("Selecciona el texto y cópialo (Ctrl+C)."); } };
}

/** Prueba MÍNIMA: el marcado exacto de la documentación (analizado por el navegador con innerHTML), con su lugar y su término de ejemplo. 1–2 eventos. */
async function docSample() {
  const extra = state.places?.[0]?.id;
  const need = extra ? 2 : 1;
  if (!state.loaded || !budget.canSpend(need)) return setStatus(`Carga el mapa y deja ≥ ${need} de presupuesto.`);
  if (!(MOCK || window.confirm(`Prueba mínima de la documentación: ${need} instanciación(es) Advanced Place Details (peticiones REALES). ¿Continuar?`))) return;
  const box = $("fullBox"); setTab("scan"); box.innerHTML = '<p class="small">Probando… no cambies de pestaña.</p><div id="docLab"></div>';
  const lab = $("docLab"), L = [`PRUEBA MÍNIMA DE LA DOCUMENTACIÓN · ${MOCK ? "SIMULADO" : "GOOGLE REAL"}`], t0 = performance.now();
  const cases = [{ name: "ejemplo de la documentación", place: "ChIJT7FdmYiAhYAROFOvrIxRJDU", q: "coffee" }];
  if (extra) cases.push({ name: "primer local de la última búsqueda", place: extra, q: "pizza" });
  for (const c of cases) {
    budget.spend(1, "Advanced Place Details (prueba mínima)"); paintBudget();
    const holder = el("div", { class: "labitem" }); lab.append(holder);
    holder.innerHTML = `<gmp-advanced-place-details><gmp-place-details-place-request place="places/${c.place}"></gmp-place-details-place-request><gmp-place-media query="${c.q}"></gmp-place-media><gmp-place-reviews query="${c.q}" rank-preference="newest"></gmp-place-reviews></gmp-advanced-place-details>`;
    try { holder.scrollIntoView({ block: "center" }); } catch { /* sin efecto */ }
    const det = holder.querySelector("gmp-advanced-place-details"), med = holder.querySelector("gmp-place-media"), rev = holder.querySelector("gmp-place-reviews");
    const t = performance.now(), res = {}, errs = [];
    for (const [k, n] of [["contenedor", det], ["media", med], ["reviews", rev]]) { n.addEventListener("gmp-load", () => { res[k] = Math.round(performance.now() - t); }); n.addEventListener("gmp-error", e => errs.push(`${k}: ${redact(JSON.stringify(e.detail ?? e.type)).slice(0, 100)}`)); }
    await sleep(9000);
    const rd = n => { try { return n; } catch { return "error"; } };
    L.push(`\n[${c.name}] término «${c.q}»`, `  gmp-load contenedor: ${res["contenedor"] ?? "NO"} ms · media: ${res.media ?? "NO"} ms · reviews: ${res.reviews ?? "NO"} ms`, `  searchReviewsCount: ${rd(rev.searchReviewsCount)} · searchMediaCount: ${rd(med.searchMediaCount)}`, `  errores: ${errs.length ? errs.join(" | ") : "ninguno"}`, `  pestaña oculta durante la prueba: ${document.hidden ? "sí" : "no"}`);
    await sleep(1500);
  }
  L.push(`\nAvisos de consola: ${consoleMsgs.length ? consoleMsgs.join(" | ") : "ninguno"}`, `Duración ${Math.round((performance.now() - t0) / 1000)} s · sin claves ni textos de reseñas.`);
  const txt = redact(L.join("\n"));
  box.insertAdjacentHTML("afterbegin", `<h3>Resultado</h3><textarea id="fullTxt" rows="12" readonly></textarea><div class="row"><button id="fullCopy">Copiar</button></div>`);
  $("fullTxt").value = txt;
  $("fullCopy").onclick = async () => { try { await navigator.clipboard.writeText(txt); setStatus("Copiado."); } catch { $("fullTxt").select(); setStatus("Selecciona el texto y cópialo (Ctrl+C)."); } };
  renderDiag();
}
function styleMarkers() {
  const sc = state.scan; if (!sc) return;
  for (const [id, m] of state.markers) {
    const c = sc.counts[id], base = state.verified[id]?.level || "";
    m.content.className = `pin ${base} ${c === undefined ? "" : typeof c !== "number" ? "mx" : c > 0 ? "m1" : "m0"}`;
  }
}
/** Muestra una lista Advanced Place List con los ids dados y comprueba (propiedad pública `places`) si respeta el orden pedido. */
async function showScanList(ids, label) {
  if (!ids.length) return setStatus("No hay locales para mostrar con ese criterio.");
  if (!budget.canSpend(1)) return setStatus("Presupuesto agotado.");
  const before = diag.snapshot();
  const l = spawn("gmp-advanced-place-list", { places: ids.map(i => `places/${i}`).join(" "), selectable: true }, `Advanced Place List (${label})`);
  l.append(itemTemplate(state.scan?.term || ""), el("gmp-place-attribution", { "light-scheme-color": "gray", "dark-scheme-color": "white" }));
  l.addEventListener("gmp-error", e => diag.error(JSON.stringify(e.detail ?? e.type)));
  l.addEventListener("gmp-select", e => { if (e.place) selectPlace(e.place, "lista escaneo"); });
  $("scanList").replaceChildren(el("h3", {}, [label]), l);
  const ok = await waitFor(l, "gmp-load", 8000);
  let got = []; try { got = (l.places || []).map(p => p.id); } catch { got = []; }
  const sameOrder = got.length === ids.length && got.every((id, i) => id === ids[i]);
  state.scanOrder = { label, requested: ids.length, returned: got.length, sameOrder, loaded: ok };
  diag.recordAction(`Lista «${label}»`, diagDelta(before), `orden respetado: ${sameOrder ? "sí" : "no/sin dato"}`);
  renderScan(); renderDiag();
}
function renderScan() {
  const host = $("scanHost"), sc = state.scan;
  if (!sc) { host.innerHTML = '<p class="small">Sin escaneo todavía. Haz una búsqueda y pulsa «Escaneo automático».</p>'; return; }
  const sp = splitByCount(sc.ids, sc.counts), ranked = rankByCount(sc.ids, sc.counts);
  const cmp = state.compareIds?.[sc.term], hidden = cmp ? hiddenCandidates(sc.ids, sc.counts, cmp.B) : null;
  const rows = sc.ids.map((id, i) => row([`#${i + 1}`, id.slice(0, 10) + "…", cellText(sc.counts[id]), (sc.counts[id] > 0 ? "coincide" : typeof sc.counts[id] === "number" ? "sin coincidencia" : "sin dato") + (sc.info?.[id] ? ` · ${sc.loadSeen[id] ? "gmp-load(reviews) en " + sc.info[id].ms + " ms" + (sc.info[id].detMs != null ? ", detalle en " + sc.info[id].detMs + " ms" : "") + `, 1.ª lectura ${sc.info[id].first}, relectura +2,5 s ${sc.counts[id]}` : "sin gmp-load(reviews)" + (sc.info[id].detMs != null ? ` (el contenedor sí cargó en ${sc.info[id].detMs} ms)` : "")}${sc.info[id].errs.length ? " · error: " + sc.info[id].errs[0] : ""}${sc.info[id].hidden ? " · pestaña en segundo plano" : ""}` : "")])).join("");
  host.innerHTML = `
    <p class="small"><b>Término:</b> «${esc(sc.term)}» (${esc(TERM_LANG[sc.term] || "")}) · ${sc.ids.length} locales · ${sc.ms} ms. <b class="warn">El recuento no es una garantía de seguridad para celíacos.</b></p>
    <div class="kv"><span>Con coincidencias</span><b>${sp.match.length}</b><span>Sin coincidencias</span><b>${sp.none.length}</b><span>Sin dato (propiedad no disponible)</span><b class="${sp.unknown.length ? "warn" : ""}">${sp.unknown.length}</b>
    ${hidden ? `<span>Con coincidencias y NO devueltos por la consulta B «restaurantes ${esc(sc.term)}»</span><b>${hidden.length}</b>` : `<span>Candidatos «ocultos»</span><b>—</b>`}</div>
    ${hidden ? "" : '<p class="small">Para calcular los candidatos «ocultos» ejecuta antes «Comparar consultas A/B» con este término y repite el escaneo.</p>'}
    <table><thead><tr><th>#</th><th>id</th><th>recuento</th><th>estado</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="scanbtns"><button id="scMatch">Mostrar solo coincidencias (1 evento)</button><button id="scRank">Ordenar por recuento (1 evento)</button></div>
    ${state.scanOrder ? `<p class="small">Última lista «${esc(state.scanOrder.label)}»: pedidos ${state.scanOrder.requested}, devueltos ${state.scanOrder.returned}, <b>orden respetado: ${state.scanOrder.sameOrder ? "sí" : "no / sin dato"}</b>.</p>` : ""}
    <p class="small">Mostrar/ordenar usa solo el atributo documentado <code>places</code> del Advanced Place List. Si Google no permite ordenar o filtrar con estos recuentos en una app comercial, esto es solo una comprobación técnica (ver consulta a Google, punto 1).</p>`;
  const b1 = $("scMatch"), b2 = $("scRank");
  if (b1) b1.onclick = () => void showScanList(sp.match, "solo coincidencias");
  if (b2) b2.onclick = () => void showScanList(ranked, "ordenadas por recuento");
}

// ------------------------------------------------------------------ paneles
const row = cells => `<tr>${cells.map((c, i) => `<td${i && /^[\d.]+$/.test(String(c)) ? ' class="num"' : ""}>${esc(c)}</td>`).join("")}</tr>`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function paintRecon() {
  const s = diag.snapshot(), uiInst = s.instTotal - (s.inst["map-load (Dynamic Maps)"] || 0);
  const r = reconcile({ inst: uiInst, updates: s.updates, billed: $("billed").value });
  $("reconOut").innerHTML = `Componentes UI Kit instanciados: <b>${uiInst}</b> · actualizaciones: <b>${s.updates}</b> → (a) ${uiInst} · (b) ${uiInst + s.updates}.<br><b>${esc(r.verdict)}</b><br>Esta página solo cuenta lo que ELLA hace en esta pestaña; si recargas, el contador se reinicia: exporta el JSON antes.`;
}
function renderDiag() {
  paintRecon();
  const host = $("diagHost"); if (!host) return;
  const s = diag.snapshot();
  const inst = Object.entries(s.inst).map(([k, v]) => row([k, v])).join("");
  const acts = diag.actions.map(a => row([a.name, a.inst, a.children ?? 0, a.updates, a.loads, a.netTotal, Object.entries(a.net).map(([k, v]) => `${k}:${v}`).join(" "), a.note])).join("");
  host.innerHTML = `
    <p class="small"><b>Tres niveles distintos.</b> <b>Instanciaciones</b>: componentes que crea esta página. <b>Actualizaciones</b>: cambios de atributos/propiedades que esta página hace. <b>Red</b>: peticiones que el navegador registra hacia Google (solo host/ruta, sin clave). <b>Facturado</b>: solo se ve en Cloud Billing (SKU «Places UI Kit (Advanced)», 24-48 h de retraso posible): compara tus totales con ese informe.</p>
    <div class="kv"><span>Instanciaciones (componentes de nivel superior)</span><b>${s.instTotal}</b><span>Elementos hijos de contenido (no facturables por sí mismos)</span><b>${s.children}</b><span>Actualizaciones</span><b>${s.updates}</b><span>gmp-load</span><b>${s.loads}</b><span>gmp-error</span><b class="${s.errors ? "warn" : ""}">${s.errors}</b><span>Red (Google)</span><b>${s.netTotal}</b></div>
    <table><thead><tr><th>Componente</th><th>n</th></tr></thead><tbody>${inst || row(["—", ""])}</tbody></table>
    <h3>Por acción</h3>
    <table><thead><tr><th>Acción</th><th>inst. (componentes)</th><th>hijos</th><th>actual.</th><th>load</th><th>red</th><th>tipos</th><th>nota</th></tr></thead><tbody>${acts || row(["—", "", "", "", "", "", "", ""])}</tbody></table>
    <p class="small">Presupuesto: ${budget.spent}/${budget.max}. ${"PerformanceObserver" in window ? "" : "Este navegador no expone PerformanceObserver: la columna «red» no es fiable."}</p>
    <div class="row"><button id="exCsv">Exportar acciones (CSV)</button><button id="exJson">Exportar todo (JSON)</button></div>`;
  host.insertAdjacentHTML("beforeend", `<h3>Avisos de la consola del navegador (redactados)</h3>${consoleMsgs.length ? "<ul class=\"small\">" + consoleMsgs.map(m => `<li>${esc(m)}</li>`).join("") + "</ul>" : '<p class="small">Ninguno.</p>'}`);
  $("exCsv").onclick = () => download("acciones.csv", toCSV(diag.actions.map(a => ({ ...a, net: JSON.stringify(a.net) }))), "text/csv");
  $("exJson").onclick = () => download("diagnostico.json", JSON.stringify({ mock: MOCK, snapshot: s, actions: diag.actions, matrix: state.matrix, compare: state.compare, labInfo: state.labInfo, budget: { max: budget.max, spent: budget.spent, log: budget.log } }, null, 2), "application/json");
}
function download(name, text, type) { const a = el("a", { href: URL.createObjectURL(new Blob([redact(text)], { type })), download: name }); document.body.append(a); a.click(); a.remove(); }
function renderTerms() {
  const host = $("termsHost");
  const base = state.matrixTerms || selTerms();
  const cols = [...base, ...($("expCombos").checked ? COMBOS : [])];
  const ids = Object.keys(state.matrix);
  const sum = summarizeMatrix(state.matrix, base);
  const head = `<tr><th>Local</th>${cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr>`;
  const body = ids.map((id, i) => row([`#${i + 1} ${id.slice(0, 8)}…`, ...cols.map(c => cellText(state.matrix[id][c]))])).join("");
  const combo = ids.map(id => COMBOS.map(c => `${esc(c)}: ${compareCombo(state.matrix[id], c.includes("celiac") ? ["gluten", "celiac"] : [], c).verdict}`).join(" · ")).join("<br>");
  host.innerHTML = `
    <p class="small"><b>Qué mide:</b> «searchReviewsCount» leído en un <code>gmp-place-reviews</code> con atributo <code>query</code>, un Advanced Place Details por local (propiedad pública documentada en la guía). «—» no probado · «n/d» no hubo evento gmp-load en el plazo o la propiedad no devolvió un número (el 0 por defecto antes de cargar NO se acepta como dato) · número = recuento. <b class="warn">No es una garantía de seguridad.</b></p>
    ${ids.length ? `<table><thead>${head}</thead><tbody>${body}</tbody></table>` : '<p class="small">Sin datos todavía.</p>'}
    ${ids.length ? `<div class="kv"><span>Con coincidencias (términos simples)</span><b>${sum.withMatch.length}</b><span>Sin coincidencias</span><b>${sum.without.length}</b><span>Sin dato</span><b>${sum.unknown.length}</b></div>` : ""}
    ${combo ? `<h3>Combinaciones (pista, no verdad)</h3><p class="small">${combo}</p>` : ""}
    ${state.labInfo ? `<h3>Recuento por ítem de lista</h3><p class="small">Propiedad en el elemento lista: <b>${state.labInfo.perItemProbe.listHasCountProp ? "existe" : "no existe"}</b> · eventos de ítems recibidos: <b>${state.labInfo.perItemProbe.itemLoadEventsSeen}</b>. ${esc(state.labInfo.perItemProbe.note)}</p>` : ""}
    ${state.compare ? `<h3>Consulta A («restaurantes» + filtro) vs B («restaurantes término»)</h3><table><thead><tr><th>término</th><th>idioma</th><th>A</th><th>B</th><th>solape de ids</th></tr></thead><tbody>${state.compare.map(r => row([r.term, r.lang, r.A, r.B, r.solape])).join("")}</tbody></table>` : ""}`;
}

// ------------------------------------------------------------------ pestañas, tema, arranque
function setTab(name) {
  document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === name));
  document.querySelectorAll(".tabbody").forEach(d => d.classList.toggle("hidden", d.id !== `tab-${name}`));
}
function applyTheme() {
  document.body.classList.toggle("theme", $("theme").checked);
  document.documentElement.style.setProperty("--card-r", `${$("radius").value}px`);
  const f = { inter: '"Inter Variable", system-ui, sans-serif', bricolage: '"Bricolage Grotesque Variable", system-ui, sans-serif', system: "system-ui, sans-serif" }[$("font").value];
  document.documentElement.style.setProperty("--ui-font", f);
}
function init() {
  if (MOCK) { document.body.append(el("div", { class: "mockwm" }, ["SIMULADO · no es Google"])); $("authorize").checked = true; $("key").value = ""; $("key").placeholder = "no hace falta en modo simulado"; }
  $("term").append(...[...TERMS, ...EXTRA_TERMS].map(t => el("option", { value: t }, [t])));
  // Términos de CONTROL (no son de gluten): si dan recuentos > 0, el mecanismo de filtro funciona y un 0 en «gluten» es un 0 real.
  $("term").append(...["pizza", "paella", "postre"].map(t => el("option", { value: t }, [`${t} (control, no es de gluten)`])));
  $("termChecks").append(...[...TERMS, ...EXTRA_TERMS].map(t => { const on = TERMS.includes(t); return el("label", {}, [el("input", { type: "checkbox", value: t, ...(on ? { checked: true } : {}) }), `${t} `, el("i", {}, [`(${TERM_LANG[t]})`])]); }));
  $("cities").append(...Object.entries(CITIES).map(([k, c]) => { const b = el("button", { "data-city": k, class: k === state.city ? "on" : "" }, [c.name]); b.onclick = () => goCity(k); return b; }));
  document.querySelectorAll(".tabs button").forEach(b => { b.onclick = () => setTab(b.dataset.tab); });
  const refresh = () => { $("btnLoad").disabled = state.loaded || !(MOCK || ($("authorize").checked && $("key").value.trim().length > 10)); };
  $("authorize").onchange = refresh; $("key").oninput = refresh; refresh();
  $("btnLoad").onclick = loadMaps;
  $("btnSearch").onclick = () => void doSearch();
  $("btnList").onclick = showList;
  $("btnBattery").onclick = () => void battery();
  $("btnScan").onclick = () => void scan();
  $("btnFull").onclick = () => void fullTest();
  $("btnEnv").onclick = () => showEnv();
  $("btnDoc").onclick = () => void docSample();
  $("billed").oninput = paintRecon;
  $("btnTerms").onclick = () => void termsExperiment();
  $("btnCompare").onclick = () => void compareQueries();
  $("btnSeed").onclick = seed;
  $("btnClear").onclick = () => { state.verified = {}; saveVerified(); renderSeedInfo(); };
  ["theme", "radius", "font"].forEach(i => { $(i).oninput = applyTheme; });
  $("acOn").onchange = () => {
    if (!$("acOn").checked || !state.loaded) { $("acHost").replaceChildren(); return; }
    budget.spend(1, "Basic Place Autocomplete"); paintBudget();
    const ac = el("gmp-basic-place-autocomplete", { placeholder: "Ciudad o ubicación…", "requested-language": "es" });
    ac.addEventListener("gmp-select", e => { const p = e.place; if (p?.location) { state.fit = false; mapEl.innerMap.setCenter(p.location); mapEl.innerMap.setZoom(14); } });
    ac.addEventListener("gmp-error", e => diag.error(JSON.stringify(e.detail ?? e.type)));
    $("acHost").replaceChildren(ac);
  };
  loadVerified(); renderSeedInfo(); applyTheme(); observe(); paintBudget(); renderDiag(); renderTerms(); renderScan();
  $("mockLink").classList.toggle("hidden", MOCK);
  window.__sb = { state, diag, scan, showScanList, selTerms, get budget() { return budget; }, doSearch, selectPlace, goCity };
}
init();
