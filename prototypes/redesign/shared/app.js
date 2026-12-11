// Propuestas de rediseño de SafeBite · prototipo navegable e INDEPENDIENTE (no forma parte de la app ni se publica).
// Sin red: mapa, fotos y datos son SIMULADOS. Cada propuesta (A, B, C) define window.PROPOSAL y su theme.css.
import { TOKENS, cssVars } from "./tokens.js";
import { CITIES, RESTAURANTS, ADMIN_QUEUE } from "./data.js";
import { LANGS, t as tr, fmtDate } from "./i18n.js";
import { IC } from "./icons.js";

const P = window.PROPOSAL, TK = TOKENS[P.id];
document.head.insertAdjacentHTML("beforeend", `<style>:root{${cssVars(TK)}}</style>`);
const root = document.documentElement;
root.dataset.p = P.id; root.dataset.layout = P.layout; root.dataset.card = P.card;

const qs = new URLSearchParams(location.search);
const SCREENS = ["explore", "detail", "favorites", "propose", "report", "profile", "login", "register", "onboarding", "admin"];
const state = {
  screen: SCREENS.includes(qs.get("screen")) ? qs.get("screen") : "explore", prev: "explore", id: qs.get("id") || "r1",
  lang: LANGS.some(l => l[0] === qs.get("lang")) ? qs.get("lang") : "es", mode: ["normal", "loading", "empty", "error"].includes(qs.get("mode")) ? qs.get("mode") : "normal",
  busy: false, city: "tarragona", q: "", suggest: qs.get("suggest") === "1", filtersOpen: qs.get("filters") === "1",
  filters: { level: 0, trust: "all", google: "all", dist: 10 }, fav: new Set(["r2", "r4"]), selected: qs.get("sel") || null,
  view: qs.get("view") === "map" ? "map" : "list", sheet: ["peek", "half", "full"].includes(qs.get("sheet")) ? qs.get("sheet") : "half",
  panned: false, zoom: 1, pan: { x: 0, y: 0 }, onb: Number(qs.get("step") || 0), sent: "", bar: qs.get("bar") !== "0",
};
if (qs.get("fav") === "0") state.fav.clear();
if (qs.get("trust")) state.filters.trust = qs.get("trust");
if (qs.get("level")) state.filters.level = Number(qs.get("level"));
const T = (k, v) => tr(state.lang, k, v);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const icon = (n, s = 20, cls = "") => `<svg class="ic ${cls}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
const byId = id => RESTAURANTS.find(r => r.id === id);
const cityName = () => CITIES.find(c => c.id === state.city)?.name ?? "";
const mode = () => (state.busy ? "loading" : state.mode);

// ---------------------------------------------------------------- filtros (mismos conceptos que la app: clasificación, fiabilidad, reseñas de Google)
const passes = (r, f, skip) => (skip === "level" || r.level >= f.level) && (skip === "trust" || f.trust === "all" || r.trust === f.trust) &&
  (skip === "google" || f.google === "all" || r.google === f.google) && r.dist <= f.dist;
const visible = () => (mode() === "empty" || mode() === "error" ? [] : RESTAURANTS.filter(r => passes(r, state.filters)));
const activeFilters = () => (state.filters.level > 0) + (state.filters.trust !== "all") + (state.filters.google !== "all") + (state.filters.dist < 10);
const countWith = (skip, patch) => RESTAURANTS.filter(r => passes(r, { ...state.filters, ...patch }, skip === "none" ? undefined : undefined)).length;

// ---------------------------------------------------------------- imágenes simuladas (ilustraciones generadas; NUNCA fotografías reales)
const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = seed => { let a = seed; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
function art(r, v = 0) {
  const R = rng(hash(r.id) + v * 977), pick = a => a[Math.floor(R() * a.length)], k = TK;
  const px = 150 + R() * 100 + (v % 2 ? 40 : -20), py = 130 + R() * 40;
  let defs = "", bg = "", shapes = "";
  if (P.id === "A") {
    bg = `<rect width="400" height="300" fill="${pick([k.peachSoft, k.skySoft, k.honeySoft, k.lilacSoft, k.roseSoft, k.sageSoft])}"/>`;
    for (let i = 0; i < 5; i++) shapes += `<circle cx="${R() * 400}" cy="${R() * 300}" r="${30 + R() * 60}" fill="${pick([k.peach, k.sage, k.honey, k.sky, k.lilac, k.rose])}" opacity=".35"/>`;
    shapes += `<circle cx="${px}" cy="${py}" r="92" fill="#fff"/><circle cx="${px}" cy="${py}" r="70" fill="${k.surface2}"/>`;
    for (let i = 0; i < 7; i++) shapes += `<circle cx="${px + (R() - .5) * 90}" cy="${py + (R() - .5) * 90}" r="${7 + R() * 12}" fill="${pick([k.peach, k.sage, k.honey, k.sky, k.lilac, k.rose])}"/>`;
  } else if (P.id === "B") {
    const c1 = pick([k.sky, k.peach, k.lilac, k.mint, k.rose, k.honey]), c2 = pick([k.honeySoft, k.skySoft, k.peachSoft, k.lilacSoft, k.roseSoft]);
    defs = `<linearGradient id="g${r.id}${v}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>`;
    bg = `<rect width="400" height="300" fill="url(#g${r.id}${v})"/>`;
    for (let x = 0; x <= 400; x += 40) shapes += `<path d="M${x} 0V300" stroke="${k.ink}" stroke-opacity=".06"/>`;
    for (let y = 0; y <= 300; y += 40) shapes += `<path d="M0 ${y}H400" stroke="${k.ink}" stroke-opacity=".06"/>`;
    shapes += `<circle cx="${px}" cy="${py}" r="88" fill="#fff" fill-opacity=".55"/><circle cx="${px}" cy="${py}" r="88" fill="none" stroke="${k.ink}" stroke-opacity=".25" stroke-width="1.5"/><circle cx="${px}" cy="${py}" r="58" fill="none" stroke="${k.ink}" stroke-opacity=".18" stroke-dasharray="3 5"/>`;
    for (let i = 0; i < 4; i++) shapes += `<rect x="${R() * 360}" y="${R() * 260}" width="${14 + R() * 26}" height="6" rx="3" fill="${k.ink}" opacity=".12"/>`;
  } else {
    defs = `<radialGradient id="g${r.id}${v}" cx=".5" cy=".45" r=".75"><stop offset="0" stop-color="#4A5A4F"/><stop offset="1" stop-color="#1E2723"/></radialGradient><radialGradient id="h${r.id}${v}"><stop offset="0" stop-color="${k.honey}" stop-opacity=".55"/><stop offset="1" stop-color="${k.honey}" stop-opacity="0"/></radialGradient>`;
    bg = `<rect width="400" height="300" fill="url(#g${r.id}${v})"/><circle cx="${px}" cy="${py}" r="170" fill="url(#h${r.id}${v})"/>`;
    shapes += `<circle cx="${px}" cy="${py + 6}" r="96" fill="#000" opacity=".22"/><circle cx="${px}" cy="${py}" r="92" fill="${k.surface}"/><circle cx="${px}" cy="${py}" r="72" fill="${k.bg}" stroke="${k.honey}" stroke-width="2"/>`;
    for (let i = 0; i < 6; i++) shapes += `<ellipse cx="${px + (R() - .5) * 100}" cy="${py + (R() - .5) * 100}" rx="${5 + R() * 9}" ry="${3 + R() * 5}" transform="rotate(${R() * 180} ${px} ${py})" fill="${pick([k.sage, k.peach, k.honey])}"/>`;
  }
  return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><defs>${defs}</defs>${bg}${shapes}</svg>`;
}
const photo = (r, v = 0) => r.photo
  ? `<div class="ph" role="img" aria-label="${esc(T("photo.alt", { name: r.name }))}">${art(r, v)}</div>`
  : `<div class="ph nophoto">${icon("camera", 26)}<span>${T("card.nophoto")}</span></div>`;

// ---------------------------------------------------------------- componentes de seguridad y verificación
const meter = n => `<span class="meter" aria-hidden="true">${[1, 2, 3].map(i => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span>`;
function verChip(r) {
  const s = r.ver?.state;
  if (s === "verified") return `<span class="vchip v-ok">${icon("shield", 16)}${T("ver.verified")}</span>`;
  if (s === "review_due") return `<span class="vchip v-warn">${icon("clock", 16)}${T("ver.review_due")}</span>`;
  if (s === "expired") return `<span class="vchip v-warn">${icon("clock", 16)}${T("ver.expired")}</span>`;
  return `<span class="vchip v-none">${T("ver.unverified")}</span>`;
}
const lvlChip = r => `<span class="lchip l${r.level}">${meter(r.level)}${T("lvl.s." + r.level)}</span>`;
const favBtn = (r, cls = "") => `<button class="fav ${cls}" data-act="fav" data-id="${r.id}" aria-pressed="${state.fav.has(r.id)}" aria-label="${esc(T(state.fav.has(r.id) ? "fav.remove" : "fav.add"))}: ${esc(r.name)}">${icon("heart", 22, state.fav.has(r.id) ? "fill" : "")}</button>`;
const distTxt = r => T("card.dist", { km: r.dist.toLocaleString(state.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });

function card(r) {
  return `<article class="card" data-id="${r.id}" data-sel="${state.selected === r.id}">
    ${photo(r)}
    <div class="cbody">
      <h3 class="cname"><button class="clink" data-act="open" data-id="${r.id}">${esc(r.name)}</button></h3>
      <p class="cmeta">${T("type." + r.type)} · ${distTxt(r)}</p>
      <div class="cflags">${verChip(r)}${lvlChip(r)}</div>
    </div>
    ${favBtn(r)}
  </article>`;
}
const skeletons = () => `<div class="skels" role="status" aria-live="polite"><span class="sr">${T("state.loading")}</span>${[1, 2, 3].map(() => `<div class="card skel" aria-hidden="true"><div class="ph"></div><div class="cbody"><i class="sk w60"></i><i class="sk w40"></i><i class="sk w80"></i></div></div>`).join("")}</div>`;
const emptyState = () => `<div class="state" role="status">${icon("search", 30)}<h3>${T("state.empty.title")}</h3><p>${T("state.empty.hint")}</p>${activeFilters() ? `<button class="btn soft" data-act="clear">${T("filter.clear")}</button>` : ""}</div>`;
const errorState = () => `<div class="state err" role="alert">${icon("alert", 30)}<h3>${T("state.error.title")}</h3><p>${T("state.error.hint")}</p><button class="btn primary" data-act="retry">${T("retry")}</button></div>`;
const listInner = items => (mode() === "loading" ? skeletons() : mode() === "error" ? errorState() : items.length ? items.map(card).join("") : emptyState());

// ---------------------------------------------------------------- mapa simulado
const MAP_SVG = `<svg class="mapsvg" viewBox="0 0 1000 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <rect width="1000" height="800" class="m-land"/>
  <path class="m-water" d="M1000 470C900 500 820 560 790 650 770 720 700 780 640 800H1000Z"/>
  <ellipse class="m-park" cx="250" cy="300" rx="120" ry="70"/><ellipse class="m-park" cx="720" cy="230" rx="90" ry="55"/><ellipse class="m-park" cx="470" cy="610" rx="100" ry="50"/>
  <g class="m-minor"><path d="M0 180H1000M0 330H1000M0 480H1000M0 640H1000M140 0V800M330 0V800M520 0V800M710 0V800M880 0V800"/></g>
  <g class="m-major"><path d="M0 420C220 380 420 460 640 380S900 300 1000 330"/><path d="M380 0C400 220 330 420 420 800"/><path d="M0 700C260 650 420 690 600 560"/></g>
  <g class="m-label"><text x="150" y="410">Rambla Muestra</text><text x="440" y="120" transform="rotate(88 440 120)">Passeig Inventat</text><text x="830" y="610">Port</text></g>
</svg>`;
function pins(items) {
  return items.map(r => {
    const ok = r.ver?.state === "verified", sel = state.selected === r.id;
    return `<button class="pin ${ok ? "is-ver" : ""} l${r.level}" style="left:${r.x}%;top:${r.y}%" data-act="pin" data-id="${r.id}" aria-pressed="${sel}" aria-label="${esc(r.name)} · ${esc(T(ok ? "ver.verified" : "ver.unverified"))} · ${esc(T("lvl.s." + r.level))}${sel ? " · " + T("pin.sel") : ""}">
      <span class="pdot">${icon(ok ? "shield" : "utensils", 16)}</span>${sel ? `<span class="plabel">${esc(r.name)}</span>` : ""}</button>`;
  }).join("");
}
function mapHTML(items) {
  const m = mode();
  return `<div class="mapcol"><div class="map" id="map" tabindex="0" role="group" aria-label="${esc(T("map.label"))}">
    <div class="maplayer" id="maplayer" style="transform:translate(${state.pan.x}px,${state.pan.y}px) scale(${state.zoom});--z:${state.zoom}">${MAP_SVG}${m === "loading" || m === "error" ? "" : pins(items)}</div>
    <div class="mapctl"><button data-act="zoom-in" aria-label="${esc(T("map.zoomin"))}">${icon("plus", 20)}</button><button data-act="zoom-out" aria-label="${esc(T("map.zoomout"))}">${icon("minus", 20)}</button></div>
    <p class="mapattr">${T("map.sim")}</p>
    <button class="searchhere" data-act="searchhere" ${state.panned ? "" : "hidden"}>${icon("search", 16)}${T("search.here")}</button>
  </div></div>`;
}

// ---------------------------------------------------------------- exploración
function searchBlock() {
  const n = activeFilters(), f = state.filters;
  const on = (c) => `aria-pressed="${c}"`;
  return `<div class="searchblock">
    <form class="searchbar" role="search" data-form="search">
      <span class="s-ic">${icon("search", 20)}</span>
      <input id="q" type="search" autocomplete="off" enterkeyhint="search" placeholder="${esc(T("search.ph"))}" value="${esc(state.q)}" aria-label="${esc(T("search.ph"))}" aria-expanded="${state.suggest}" aria-controls="suggest">
      <span class="kbd" aria-hidden="true">/</span>
    </form>
    <ul id="suggest" class="suggest" ${state.suggest ? "" : "hidden"}>${suggestInner()}</ul>
    <div class="chips" role="group" aria-label="${esc(T("filters"))}">
      <button class="chip fbtn" data-act="filters" aria-haspopup="dialog" aria-label="${esc(T("filters"))}${n ? " · " + esc(T("filters.n", { n })) : ""}">${icon("sliders", 18)}${T("filters")}${n ? `<b class="cnt">${n}</b>` : ""}</button>
      <button class="chip" data-act="q-verified" ${on(f.trust === "verified")}>${icon("shield", 16)}${T("filter.verified")}</button>
      <button class="chip" data-act="q-protocol" ${on(f.level === 2)}>${T("filter.protocol")}</button>
      <button class="chip" data-act="q-gf100" ${on(f.level === 3)}>${T("filter.gf100")}</button>
    </div>
  </div>`;
}
const suggestInner = () => `<li><button data-act="city" data-id="geo">${icon("navigation", 18)}${T("search.myloc")}</button></li>` +
  CITIES.filter(c => c.name.toLowerCase().includes(state.q.trim().toLowerCase())).map(c => `<li><button data-act="city" data-id="${c.id}">${icon("pin", 18)}<span>${c.name}<small>${c.sub}</small></span></button></li>`).join("");

function filtersPanel() {
  const f = state.filters, sections = [];
  const seg = (name, opts, cur) => `<div class="seg" role="group" aria-label="">${opts.map(([v, label, count]) => `<button data-act="set-${name}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${label}${count != null ? `<b>${count}</b>` : ""}</button>`).join("")}</div>`;
  const lvlCount = l => RESTAURANTS.filter(r => passes(r, { ...f, level: l })).length;
  const trCount = v => RESTAURANTS.filter(r => passes(r, { ...f, trust: v })).length;
  const goCount = v => RESTAURANTS.filter(r => passes(r, { ...f, google: v })).length;
  sections.push(`<section><h3>${T("filter.levelLabel")}</h3>${seg("level", [[0, T("filter.all"), lvlCount(0)], [1, T("filter.options"), lvlCount(1)], [2, T("filter.protocol"), lvlCount(2)], [3, T("filter.gf100"), lvlCount(3)]], f.level)}</section>`);
  sections.push(`<section><h3>${T("filter.trustLabel")}</h3><div class="radios">${["all", "verified", "declared", "reviews", "insufficient"].map(v => `<button class="radio" data-act="set-trust" data-v="${v}" role="radio" aria-checked="${f.trust === v}"><span class="rdot"></span><span class="rtxt">${T(v === "all" ? "filter.all" : "trust." + v)}</span><b>${trCount(v)}</b></button>`).join("")}</div></section>`);
  sections.push(`<section><h3>${T("filter.googleLabel")}</h3>${seg("google", [["all", T("filter.all"), goCount("all")], ["mentions", T("filter.google.mentions"), goCount("mentions")], ["none", T("filter.google.none"), goCount("none")]], f.google)}</section>`);
  sections.push(`<section><h3><label for="dist">${T("filter.distance")}</label> <output id="distout">${f.dist} km</output></h3><input id="dist" type="range" min="1" max="10" step="1" value="${f.dist}" data-act="set-dist"></section>`);
  return `<div class="scrim" data-act="close-filters" ${state.filtersOpen ? "" : "hidden"}></div>
  <aside class="filters" id="filters" role="dialog" aria-modal="${state.filtersOpen}" aria-label="${esc(T("filters"))}" data-open="${state.filtersOpen}">
    <header><h2>${T("filters")}</h2><button class="iconbtn" data-act="close-filters" aria-label="${esc(T("close"))}">${icon("x", 20)}</button></header>
    <div class="fbody">${sections.join("")}</div>
    <footer><button class="btn ghost" data-act="clear">${T("filter.clear")}</button><button class="btn primary" data-act="close-filters">${T("filter.show", { n: visible().length })}</button></footer>
  </aside>`;
}

function explore() {
  const items = visible(), m = mode();
  const count = m === "loading" ? T("state.loading") : m === "error" ? T("state.error.title") : T("results.count", { n: items.length });
  return `<div class="explore" data-view="${state.view}" data-sheet="${state.sheet}" data-mode="${m}">
    ${searchBlock()}
    ${filtersPanel()}
    ${mapHTML(items)}
    <section class="panel" aria-label="${esc(T("results.count", { n: items.length }))}">
      <button class="grab" data-act="grab" aria-label="${esc(T("sheet.expand"))}"><i></i></button>
      <div class="phead"><h2 class="pcount" aria-live="polite">${count}${m === "normal" ? `<small>${T("list.in", { city: cityName() })}</small>` : ""}</h2>
        <button class="vtoggle" data-act="toggle-view">${icon(state.view === "list" ? "map" : "list", 18)}${T(state.view === "list" ? "view.map" : "view.list")}</button></div>
      <div class="list" id="list" aria-busy="${m === "loading"}">${listInner(items)}</div>
    </section>
  </div>`;
}

// ---------------------------------------------------------------- ficha detallada
function safetyBlock(r) {
  const s = r.ver?.state, fmt = d => fmtDate(state.lang, d);
  let vtxt, vcls, vicon;
  if (s === "verified") { vcls = "ok"; vicon = "shield"; vtxt = `<strong>${T("trust.verified")}</strong><span>${T("review.verified", { date: fmt(r.ver.at), until: fmt(r.ver.until) })}${r.expiring ? ` · <em>${T("review.expiring", { days: r.expiring })}</em>` : ""}</span>`; }
  else if (s === "review_due") { vcls = "warn"; vicon = "clock"; vtxt = `<strong>${T("ver.review_due")}</strong><span>${T("review.review_due", { date: fmt(r.ver.at) })}</span>`; }
  else if (s === "expired") { vcls = "warn"; vicon = "clock"; vtxt = `<strong>${T("ver.expired")}</strong><span>${T("review.expired", { date: fmt(r.ver.at) })}</span>`; }
  else { vcls = "none"; vicon = "info"; vtxt = `<strong>${T("ver.unverified")}</strong><span>${T("review.none")}</span>`; }
  return `<section class="safety" id="safety" aria-labelledby="h-safety">
    <h2 id="h-safety">${T("detail.safety")}</h2>
    <div class="srow v-${vcls}"><span class="sico">${icon(vicon, 24)}</span><div><small>${T("detail.verif")}</small>${vtxt}</div></div>
    <div class="srow lv l${r.level}"><span class="sico">${meter(r.level)}</span><div><small>${T("detail.declared")}</small><strong>${T("lvl." + r.level)}</strong><span>${T("lvl.d." + r.level)}</span></div></div>
    ${r.caution ? `<div class="srow caution" role="note"><span class="sico">${icon("alert", 24)}</span><div><small>${T("detail.notice")}</small><span>${T("warning." + r.caution)}</span></div></div>` : ""}
    <p class="snote">${icon("info", 16)}${T("safety.note")}</p>
  </section>`;
}
function detail(r) {
  const n = Math.max(1, r.photos), imgs = r.photo ? Array.from({ length: n }, (_, i) => `<div class="gimg">${photo(r, i)}</div>`).join("") : `<div class="gimg">${photo(r)}</div>`;
  const prot = r.protocols.length ? `<ul class="plist">${r.protocols.map(p => `<li>${icon("check", 18)}${T("protocol." + p)}</li>`).join("")}</ul><p class="muted">${T("protocol.declaredby")}</p>` : `<p class="muted">${T("protocol.none")}</p>`;
  const evid = r.evidence.length ? `<ul class="evlist">${r.evidence.map(e => `<li><span class="evk">${T("evidence." + e.kind)}<time>${fmtDate(state.lang, e.at)}</time></span><span>${esc(e.note)}</span></li>`).join("")}</ul>` : `<p class="muted">${T("evidence.none")}</p>`;
  return `<article class="detail" data-photo="${!!r.photo}">
    <div class="dhero">
      <div class="dtop"><button class="iconbtn round" data-act="back" aria-label="${esc(T("back"))}">${icon("left", 22)}</button>${favBtn(r, "round")}</div>
      <div class="gallery" role="group" aria-label="${esc(T("gallery.aria", { name: r.name }))}" tabindex="0">${imgs}</div>
      <p class="gnote">${r.photo ? T("photos.sim") : T("photos.none")}</p>
    </div>
    <div class="dbody">
      <header class="dhead"><p class="dtype">${T("type." + r.type)} · ${distTxt(r)}</p><h1>${esc(r.name)}</h1><p class="daddr">${icon("pin", 18)}${esc(r.address)}</p></header>
      <nav class="dtabs" aria-label="${esc(T("detail.safety"))}"><a href="#safety">${T("detail.safety")}</a><a href="#protocols">${T("detail.protocols").split(" ")[0]}</a><a href="#evidence">${T("detail.evidence")}</a><a href="#reviews">${T("detail.reviews").split(" ")[0]}</a><a href="#contact">${T("detail.contact")}</a></nav>
      ${safetyBlock(r)}
      <section id="protocols"><h2>${T("detail.protocols")}</h2>${prot}</section>
      <section id="evidence"><h2>${T("detail.evidence")}</h2>${evid}</section>
      <section id="reviews" class="rvw"><h2>${T("detail.reviews")}</h2><div class="rvbox"><span class="badge-design">${icon("sparkle", 14)}${T("doc.soon")}</span><p>${T("detail.reviews.note")}</p></div></section>
      <section id="contact"><h2>${T("detail.contact")}</h2><ul class="clist">
        <li>${icon("pin", 20)}<span>${esc(r.address)}</span></li>
        ${r.phone ? `<li>${icon("phone", 20)}<a href="#" data-act="noop">${esc(r.phone)}</a></li>` : ""}
        ${r.web ? `<li>${icon("globe", 20)}<a href="#" data-act="noop">${esc(r.web)}</a></li>` : ""}</ul>
        <button class="btn ghost reportbtn" data-act="report">${icon("flag", 18)}${T("detail.report")}</button></section>
    </div>
    <div class="dbar"><a class="btn primary" href="#" data-act="noop">${icon("navigation", 18)}${T("detail.directions")}</a>${r.phone ? `<a class="btn soft" href="#" data-act="noop">${icon("phone", 18)}${T("detail.call")}</a>` : ""}</div>
  </article>`;
}

// ---------------------------------------------------------------- otras pantallas (propuestas de diseño; varias aún no existen en la app)
const designTag = () => `<p class="dtag">${icon("sparkle", 14)}${T("design.proposal")}</p>`;
const field = (id, label, type = "text", extra = "") => `<label class="field" for="${id}"><span>${label}</span><input id="${id}" type="${type}" ${extra}></label>`;
const sentMsg = () => (state.sent ? `<p class="sent" role="status">${icon("check", 18)}${T("sent")}</p>` : "");
function login() {
  return `<div class="page narrow auth"><div class="brandmark">${logo()}<span>SafeBite</span></div><h1>${T("login.title")}</h1><p class="lead">${T("login.sub")}</p>
    <form class="form" data-form="login">${field("em", T("login.email"), "email", 'autocomplete="email" placeholder="nombre@ejemplo.com"')}
      <button class="btn primary block" type="submit">${icon("mail", 18)}${T("login.magic")}</button></form>
    <p class="or"><span>${T("login.or")}</span></p><button class="btn ghost block" data-act="noop">${icon("globe", 18)}${T("login.google")}</button>${sentMsg()}
    <p class="alt">${T("login.noaccount")} <button class="linkbtn" data-act="go" data-v="register">${T("register.create")}</button></p></div>`;
}
function register() {
  return `<div class="page narrow auth">${designTag()}<div class="brandmark">${logo()}<span>SafeBite</span></div><h1>${T("register.title")}</h1><p class="lead">${T("login.sub")}</p>
    <form class="form" data-form="register">${field("nm", T("register.name"), "text", 'autocomplete="name"')}${field("em", T("login.email"), "email", 'autocomplete="email"')}
      <button class="btn primary block" type="submit">${T("register.create")}</button></form>${sentMsg()}
    <p class="alt">${T("register.have")} <button class="linkbtn" data-act="go" data-v="login">${T("login.title")}</button></p></div>`;
}
function onboarding() {
  const steps = [["search", "onb.1"], ["layers", "onb.2"], ["shield", "onb.3"]], i = Math.min(state.onb, 2), [ic, k] = steps[i];
  return `<div class="page narrow onb">${designTag()}<button class="linkbtn skipbtn" data-act="onb-skip">${T("onb.skip")}</button>
    <div class="onbart" aria-hidden="true">${icon(ic, 56)}</div><h1>${T(k + ".title")}</h1><p class="lead">${T(k + ".text")}</p>
    <div class="dots" role="img" aria-label="${i + 1} / 3">${[0, 1, 2].map(j => `<i class="${j === i ? "on" : ""}"></i>`).join("")}</div>
    <button class="btn primary block" data-act="${i === 2 ? "onb-skip" : "onb-next"}">${T(i === 2 ? "onb.start" : "onb.next")}</button></div>`;
}
function favorites() {
  const list = RESTAURANTS.filter(r => state.fav.has(r.id));
  return `<div class="page wide">${designTag()}<h1>${T("favs.title")}</h1>${list.length ? `<div class="cardgrid">${list.map(card).join("")}</div>` :
    `<div class="state">${icon("heart", 30)}<h3>${T("favs.empty")}</h3><p>${T("favs.hint")}</p><button class="btn primary" data-act="go" data-v="explore">${T("favs.explore")}</button></div>`}</div>`;
}
function propose() {
  return `<div class="page narrow"><h1>${T("propose.title")}</h1><p class="lead">${T("propose.note")}</p>
    <form class="form" data-form="propose">${field("pn", T("propose.name"), "text", "required")}${field("pa", T("propose.address"), "text", "autocomplete=\"street-address\"")}
      <label class="field"><span>${T("propose.type")}</span><select>${["restaurant", "bakery", "cafe", "pizzeria", "tapas", "icecream", "grill"].map(x => `<option>${T("type." + x)}</option>`).join("")}</select></label>
      <fieldset class="field"><legend>${T("propose.level")}</legend><div class="seg">${[1, 2, 3].map(l => `<button type="button" aria-pressed="${l === 1}" data-act="noop">${T("lvl.s." + l)}</button>`).join("")}</div></fieldset>
      ${field("pl", T("propose.link"), "url", 'placeholder="https://"')}
      <label class="field"><span>${T("propose.notes")}</span><textarea rows="3"></textarea></label>
      <button class="btn primary block" type="submit">${T("propose.send")}</button></form>${sentMsg()}</div>`;
}
function report() {
  const r = byId(state.id) ?? RESTAURANTS[0];
  return `<div class="page narrow"><button class="linkbtn backlink" data-act="back">${icon("left", 18)}${T("back")}</button><h1>${T("report.title")}</h1><p class="lead">${esc(r.name)}</p>
    <p class="urgent" role="note">${icon("alert", 18)}${T("report.urgent")}</p>
    <form class="form" data-form="report"><fieldset class="field"><legend>${T("report.what")}</legend><div class="radios">${["info", "closed", "cross", "other"].map((o, i) => `<label class="radio"><input type="radio" name="why" ${i === 0 ? "checked" : ""}><span class="rdot"></span><span class="rtxt">${T("report.opt." + o)}</span></label>`).join("")}</div></fieldset>
      <label class="field"><span>${T("report.details")}</span><textarea rows="4"></textarea></label><button class="btn primary block" type="submit">${T("report.send")}</button></form>${sentMsg()}</div>`;
}
function profile() {
  return `<div class="page narrow">${designTag()}<div class="avatar" aria-hidden="true">${icon("user", 32)}</div><h1>${T("profile.title")}</h1><p class="lead">${T("user.guest")}</p>
    <label class="field"><span>${T("profile.lang")}</span><select data-sel="lang">${LANGS.map(([c, n]) => `<option value="${c}" ${c === state.lang ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    <ul class="menu"><li><button data-act="go" data-v="favorites">${icon("heart", 20)}${T("profile.saved")}<b>${state.fav.size}</b>${icon("right", 18)}</button></li>
      <li><button data-act="go" data-v="propose">${icon("plus", 20)}${T("profile.proposals")}${icon("right", 18)}</button></li>
      <li><button data-act="noop">${icon("shield", 20)}${T("profile.privacy")}${icon("right", 18)}</button></li>
      <li><button data-act="go" data-v="admin">${icon("settings", 20)}${T("profile.admin")}${icon("right", 18)}</button></li></ul>
    <button class="btn ghost block" data-act="go" data-v="login">${icon("logout", 18)}${T("profile.signin")}</button></div>`;
}
function admin() {
  const rows = ADMIN_QUEUE.map(q => `<tr><td data-l="${T("admin.col.venue")}"><strong>${esc(q.name)}</strong><small>${T("type." + q.type)}</small></td><td data-l="${T("admin.col.kind")}">${T("admin.kind." + q.kind)}</td>
    <td data-l="${T("admin.col.state")}"><span class="st st-${q.state}">${T("admin.state." + q.state)}</span></td><td data-l="${T("admin.col.age")}">${T("days", { n: q.age })}</td>
    <td class="acts"><button class="btn soft sm" data-act="noop">${T("admin.open")}</button></td></tr>`).join("");
  return `<div class="page wide">${designTag()}<h1>${T("admin.title")}</h1>
    <div class="stats"><div><b>${ADMIN_QUEUE.length}</b>${T("admin.stat.queue")}</div><div><b>1</b>${T("admin.stat.reports")}</div><div><b>1</b>${T("admin.stat.expiring")}</div></div>
    <h2>${T("admin.queue")}</h2><div class="tablewrap"><table class="qtable"><thead><tr><th>${T("admin.col.venue")}</th><th>${T("admin.col.kind")}</th><th>${T("admin.col.state")}</th><th>${T("admin.col.age")}</th><th><span class="sr">…</span></th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

// ---------------------------------------------------------------- estructura general
const logo = () => `<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="10" class="lg-bg"/><circle cx="16" cy="16" r="8.5" class="lg-plate"/><path d="m11.8 16.2 3 3 5.6-6" class="lg-check" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const NAV = [["explore", "compass", "nav.explore"], ["favorites", "heart", "nav.favs"], ["propose", "plus", "nav.propose"], ["profile", "user", "nav.profile"]];
const navKey = s => (s === "detail" || s === "report" ? state.prev === "favorites" ? "favorites" : "explore" : ["login", "register", "onboarding", "admin"].includes(s) ? "profile" : s);
function nav(cls) {
  return `<nav class="${cls}" aria-label="${esc(T("nav.aria"))}">${NAV.map(([s, ic, k]) => `<button data-act="go" data-v="${s}" ${navKey(state.screen) === s ? 'aria-current="page"' : ""}>${icon(ic, 24, "nv")}<span>${T(k)}</span></button>`).join("")}</nav>`;
}
function protobar() {
  if (!state.bar) return "";
  return `<div class="protobar" role="region" aria-label="prototype"><span class="pb-msg"><b>${P.id}</b> · ${T("proto.sim")}</span>
    <label>${T("proto.go")}<select data-sel="screen">${SCREENS.map(s => `<option value="${s}" ${s === state.screen ? "selected" : ""}>${T("scr." + s)}</option>`).join("")}</select></label>
    <label>${T("proto.states")}<select data-sel="mode">${["normal", "loading", "empty", "error"].map(m => `<option value="${m}" ${m === state.mode ? "selected" : ""}>${T("proto." + m)}</option>`).join("")}</select></label>
    <label>${T("profile.lang")}<select data-sel="lang">${LANGS.map(([c, n]) => `<option value="${c}" ${c === state.lang ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>`;
}
function body() {
  switch (state.screen) {
    case "detail": return detail(byId(state.id) ?? RESTAURANTS[0]);
    case "favorites": return favorites(); case "propose": return propose(); case "report": return report(); case "profile": return profile();
    case "login": return login(); case "register": return register(); case "onboarding": return onboarding(); case "admin": return admin();
    default: return explore();
  }
}
function render() {
  const app = document.getElementById("app"), sc = app.querySelector(".screen"), list = app.querySelector("#list"), top = sc?.scrollTop ?? 0, ltop = list?.scrollTop ?? 0;
  const keepFocus = document.activeElement?.id === "q";
  root.lang = state.lang;
  app.innerHTML = `<a class="skip" href="#main">${T("skip")}</a>${protobar()}<div class="shell" data-screen="${state.screen}" data-bar="${state.bar}">
    <header class="topbar"><button class="brandbtn" data-act="go" data-v="explore" aria-label="SafeBite">${logo()}<span class="wm">SafeBite</span></button>${nav("toptabs")}
      <button class="iconbtn avatarbtn" data-act="go" data-v="profile" aria-label="${esc(T("nav.profile"))}">${icon("user", 20)}</button></header>
    <main id="main" class="screen" tabindex="-1">${body()}</main>${nav("bottomnav")}</div>`;
  const sc2 = app.querySelector(".screen"); if (sc2) sc2.scrollTop = top;
  const l2 = app.querySelector("#list"); if (l2) l2.scrollTop = ltop;
  if (keepFocus) { const q = app.querySelector("#q"); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }
  if (state.screen === "explore") { const sel = app.querySelector(".card[data-sel=true]"); if (sel && state.selected && state._scrollTo) { sel.scrollIntoView({ block: "nearest", inline: "center" }); state._scrollTo = false; } }
}
const rerenderLight = () => render();

function simulateLoad(ms = 900) { state.busy = true; state.panned = false; render(); setTimeout(() => { state.busy = false; render(); }, ms); }
function go(screen, extra = {}) {
  if (screen !== state.screen && !["report"].includes(screen) && state.screen !== "report") state.prev = state.screen;
  if (screen === "report") state.prev = state.screen;
  Object.assign(state, { screen, sent: "", filtersOpen: false, suggest: false }, extra);
  render(); document.getElementById("main")?.focus({ preventScroll: true });
}

document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]"); if (!el) { if (state.suggest && !e.target.closest(".searchblock")) { state.suggest = false; render(); } return; }
  const act = el.dataset.act, id = el.dataset.id, v = el.dataset.v;
  if (act === "noop") { e.preventDefault(); return; }
  if (act === "go") return go(v);
  if (act === "open") { state.selected = id; return go("detail", { id }); }
  if (act === "back") return go(state.screen === "report" ? "detail" : state.prev === "detail" ? "explore" : state.prev || "explore");
  if (act === "fav") { const k = id || state.id; state.fav.has(k) ? state.fav.delete(k) : state.fav.add(k); return render(); }
  if (act === "filters") { state.filtersOpen = true; render(); document.querySelector("#filters button, #filters input")?.focus(); return; }
  if (act === "close-filters") { state.filtersOpen = false; return render(); }
  if (act === "clear") { state.filters = { level: 0, trust: "all", google: "all", dist: 10 }; return render(); }
  if (act === "q-verified") { state.filters.trust = state.filters.trust === "verified" ? "all" : "verified"; return render(); }
  if (act === "q-protocol") { state.filters.level = state.filters.level === 2 ? 0 : 2; return render(); }
  if (act === "q-gf100") { state.filters.level = state.filters.level === 3 ? 0 : 3; return render(); }
  if (act === "set-level") { state.filters.level = Number(v); return render(); }
  if (act === "set-trust") { state.filters.trust = v; return render(); }
  if (act === "set-google") { state.filters.google = v; return render(); }
  if (act === "city") { state.city = v === "geo" ? "tarragona" : v; state.q = v === "geo" ? "" : cityName(); state.suggest = false; state.pan = { x: 0, y: 0 }; state.zoom = 1; return simulateLoad(); }
  if (act === "searchhere" || act === "retry") { if (act === "retry") state.mode = "normal"; return simulateLoad(); }
  if (act === "toggle-view") { state.view = state.view === "list" ? "map" : "list"; return render(); }
  if (act === "grab") { state.sheet = state.sheet === "peek" ? "half" : state.sheet === "half" ? "full" : "peek"; return render(); }
  if (act === "pin") { state.selected = state.selected === id ? null : id; state._scrollTo = true; if (state.sheet === "peek" && state.selected) state.sheet = "half"; return render(); }
  if (act === "zoom-in" || act === "zoom-out") { state.zoom = Math.max(0.8, Math.min(2.2, state.zoom + (act === "zoom-in" ? 0.25 : -0.25))); state.panned = true; return render(); }
  if (act === "onb-next") { state.onb++; return render(); }
  if (act === "onb-skip") { state.onb = 0; return go("explore"); }
});
document.addEventListener("input", e => {
  if (e.target.id === "q") { state.q = e.target.value; state.suggest = true; const u = document.getElementById("suggest"); if (u) { u.hidden = false; u.innerHTML = suggestInner(); } e.target.setAttribute("aria-expanded", "true"); }
  if (e.target.dataset?.act === "set-dist") { state.filters.dist = Number(e.target.value); document.getElementById("distout").textContent = e.target.value + " km"; }
});
document.addEventListener("change", e => {
  if (e.target.dataset?.act === "set-dist") return render();
  const s = e.target.dataset?.sel; if (!s) return;
  if (s === "lang") { state.lang = e.target.value; return render(); }
  if (s === "mode") { state.mode = e.target.value; return render(); }
  if (s === "screen") return go(e.target.value);
});
document.addEventListener("focusin", e => { if (e.target.id === "q" && !state.suggest) { state.suggest = true; const u = document.getElementById("suggest"); if (u) { u.hidden = false; u.innerHTML = suggestInner(); } } });
document.addEventListener("submit", e => {
  e.preventDefault(); const f = e.target.dataset.form;
  if (f === "search") { const c = CITIES.find(c => c.name.toLowerCase().includes(state.q.trim().toLowerCase())); state.suggest = false; if (c) { state.city = c.id; state.q = c.name; } return simulateLoad(); }
  state.sent = f; render();
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") { if (state.filtersOpen) { state.filtersOpen = false; render(); } else if (state.suggest) { state.suggest = false; render(); } }
  if (e.key === "/" && state.screen === "explore" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); document.getElementById("q")?.focus(); }
});
// arrastrar el mapa (sin redibujar: solo transform) y arrastrar el panel inferior en móvil
let drag = null;
document.addEventListener("pointerdown", e => {
  const map = e.target.closest(".map"); if (map && !e.target.closest("button")) { drag = { k: "map", x: e.clientX, y: e.clientY, px: state.pan.x, py: state.pan.y, moved: false }; map.setPointerCapture?.(e.pointerId); }
  const g = e.target.closest(".grab"); if (g) drag = { k: "sheet", y: e.clientY, moved: false };
});
document.addEventListener("pointermove", e => {
  if (!drag) return;
  if (drag.k === "map") { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true; state.pan = { x: drag.px + dx, y: drag.py + dy }; const l = document.getElementById("maplayer"); if (l) l.style.transform = `translate(${state.pan.x}px,${state.pan.y}px) scale(${state.zoom})`; }
});
document.addEventListener("pointerup", e => {
  if (!drag) return;
  if (drag.k === "map" && drag.moved) { state.panned = true; document.querySelector(".searchhere")?.removeAttribute("hidden"); }
  if (drag.k === "sheet") { const dy = e.clientY - drag.y; if (Math.abs(dy) > 30) { const o = ["peek", "half", "full"], i = o.indexOf(state.sheet); state.sheet = o[Math.max(0, Math.min(2, i + (dy < 0 ? 1 : -1)))]; drag.moved = true; render(); } }
  const wasMove = drag.moved; drag = null; if (wasMove) { const stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; document.addEventListener("click", stop, { capture: true, once: true }); }
});

render();
window.__sb = { state, render, go };
