// SafeBite · prototipo de diseño v2 (propuesta única). Independiente de la app: datos, mapa y fotos SIMULADOS y rotulados.
// Sin red. Parámetros: ?screen=detail&id=r1&lang=ca&mode=empty|loading|error&filters=1&detent=peek|half|full&sel=r3&bar=0
import { CITIES, RESTAURANTS, ADMIN_QUEUE } from "./data.js";
import { LANGS, t as tr, fmtDate } from "./i18n.js";
import { IC } from "./icons.js";
import { PHOTO_FILES } from "./photos.js";

const qs = new URLSearchParams(location.search);
// Color de marca (única variable de color del sistema). Todos verificados AA con blanco y con gris 50. ?brand=blue|orange|teal|violet
export const BRANDS = { blue: ["#1F5BFF", "#1747CC", "Azul"], orange: ["#C2410C", "#9A3412", "Naranja"], teal: ["#0E7C86", "#0B6169", "Turquesa"], violet: ["#6B3FE0", "#5430B8", "Violeta"] };
const brandKey = BRANDS[qs.get("brand")] ? qs.get("brand") : "blue";
document.documentElement.style.setProperty("--brand", BRANDS[brandKey][0]); document.documentElement.style.setProperty("--brand-d", BRANDS[brandKey][1]);
const SCREENS = ["explore", "detail", "favorites", "propose", "report", "profile", "login", "register", "onboarding", "admin"];
const state = {
  screen: SCREENS.includes(qs.get("screen")) ? qs.get("screen") : "explore", prev: "explore", id: qs.get("id") || "r1",
  lang: LANGS.some(l => l[0] === qs.get("lang")) ? qs.get("lang") : "es", mode: ["normal", "loading", "empty", "error"].includes(qs.get("mode")) ? qs.get("mode") : "normal",
  busy: false, city: "tarragona", q: "", suggest: false, filtersOpen: qs.get("filters") === "1",
  filters: { level: 0, trust: "all", google: "all", dist: 10 }, fav: new Set(qs.get("fav") === "0" ? [] : ["r2", "r4"]),
  selected: qs.get("sel") || null, detent: ["peek", "half", "full"].includes(qs.get("detent")) ? qs.get("detent") : "half",
  panned: false, zoom: 1, pan: { x: 0, y: 0 }, onb: Number(qs.get("step") || 0), sent: "", bar: qs.get("bar") !== "0", enter: false,
};
if (qs.get("trust")) state.filters.trust = qs.get("trust");
if (qs.get("level")) state.filters.level = Number(qs.get("level"));
const T = (k, v) => tr(state.lang, k, v);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const icon = (n, s = 22, cls = "") => `<svg class="ic ${cls}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
const byId = id => RESTAURANTS.find(r => r.id === id);
const cityName = () => CITIES.find(c => c.id === state.city)?.name ?? "";
const mode = () => (state.busy ? "loading" : state.mode);
const desktop = () => matchMedia("(min-width:1024px)").matches;

// ---------- marca: disco musgo con mordisco y marca de verificación (el sello de confianza)
let uid = 0;
const seal = (s = 18) => { const id = "m" + ++uid; return `<svg class="seal" width="${s}" height="${s}" viewBox="0 0 32 32" aria-hidden="true"><defs><mask id="${id}"><rect width="32" height="32" fill="#fff"/><circle cx="26" cy="6" r="6.5" fill="#000"/></mask></defs><circle cx="16" cy="16" r="15" fill="currentColor" mask="url(#${id})"/><path d="m9.5 17 4.5 4.5 8.5-9.5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`; };

// ---------- filtros (mismos conceptos que la app: clasificación, fiabilidad, reseñas de Google, distancia)
const passes = (r, f) => r.level >= f.level && (f.trust === "all" || r.trust === f.trust) && (f.google === "all" || r.google === f.google) && r.dist <= f.dist;
const visible = () => (mode() === "empty" || mode() === "error" ? [] : RESTAURANTS.filter(r => passes(r, state.filters)));
const activeFilters = () => (state.filters.level > 0) + (state.filters.trust !== "all") + (state.filters.google !== "all") + (state.filters.dist < 10);
const quick = () => { const f = state.filters; if (f.trust === "verified" && f.level === 0) return "verified"; if (f.trust === "all" && f.level === 2) return "protocol"; if (f.trust === "all" && f.level === 3) return "gf100"; if (!f.level && f.trust === "all") return "all"; return ""; };

// ---------- fotos: ranura real assets/photos/<id>-<n>.jpg; si no existe, tono plano. SIEMPRE rotuladas como ilustrativas.
const TONES = ["#E6E9EF", "#E2E6ED", "#E9ECF1", "#E4E8EE", "#E7EAF0"];
const tone = r => TONES[parseInt(r.id.slice(1), 10) % TONES.length];
function photo(r, n = 1, cls = "") {
  if (!r.photo) return `<div class="ph none ${cls}">${icon("camera", 26)}<span>${T("card.nophoto")}</span></div>`;
  return `<div class="ph ${cls}" style="--tone:${tone(r)}" role="img" aria-label="${esc(T("photo.alt", { name: r.name }))}"><span class="ph-glyph">${icon("camera", 28)}</span>${PHOTO_FILES.includes(`${r.id}-${n}.jpg`) ? `<img src="assets/photos/${r.id}-${n}.jpg" alt="" loading="lazy">` : ""}<span class="ph-cap">${T("photo.ill")}</span></div>`;
}
const favBtn = (r, cls = "") => `<button class="fav ${cls}" data-act="fav" data-id="${r.id}" aria-pressed="${state.fav.has(r.id)}" aria-label="${esc(T(state.fav.has(r.id) ? "fav.remove" : "fav.add"))}: ${esc(r.name)}">${icon("heart", 22, state.fav.has(r.id) ? "fill" : "")}</button>`;
const distTxt = r => T("card.dist", { km: r.dist.toLocaleString(state.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });

// una sola línea de seguridad: sello + estado · nivel
function safeLine(r) {
  const s = r.ver?.state, lv = T("lvl.s." + r.level);
  if (s === "verified") return `<p class="safe"><span class="ok">${seal(17)}<b>${T("ver.verified")}</b></span><i>·</i><span>${lv}</span></p>`;
  if (s === "review_due" || s === "expired") return `<p class="safe"><span class="warn">${icon("clock", 17)}<b>${T("ver." + s)}</b></span><i>·</i><span>${lv}</span></p>`;
  return `<p class="safe"><span class="none"><svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.7"/></svg><b>${T("ver.unverified")}</b></span><i>·</i><span>${lv}</span></p>`;
}
const row = (r, cls = "") => `<article class="row ${cls}" data-id="${r.id}" data-sel="${state.selected === r.id}">
  <div class="media">${photo(r)}${favBtn(r)}</div>
  <h3 class="name"><button class="rl" data-act="open" data-id="${r.id}">${esc(r.name)}</button></h3>
  <p class="meta">${T("type." + r.type)} · ${distTxt(r)}</p>${safeLine(r)}</article>`;
const skeleton = () => `<div class="skel" role="status" aria-live="polite"><span class="sr">${T("state.loading")}</span>${[1, 2, 3].map(() => `<div aria-hidden="true"><i class="b p"></i><i class="b w60"></i><i class="b w40"></i></div>`).join("")}</div>`;
const emptyState = () => `<div class="state" role="status"><h3>${T("state.empty.title")}</h3><p>${T("state.empty.hint")}</p>${activeFilters() ? `<button class="btn line" data-act="clear">${T("filter.clear")}</button>` : ""}</div>`;
const errorState = () => `<div class="state err" role="alert"><h3>${T("state.error.title")}</h3><p>${T("state.error.hint")}</p><button class="btn solid" data-act="retry">${T("retry")}</button></div>`;
const listInner = items => {
  if (mode() === "loading") return skeleton(); if (mode() === "error") return errorState(); if (!items.length) return emptyState();
  const ver = items.filter(r => r.ver?.state === "verified").slice(0, 4);
  if (quick() === "all" && !activeFilters() && ver.length >= 2) return `<section class="car"><h3 class="sec">${T("sec.verified")}</h3><div class="strip">${ver.map(r => row(r, "tile")).join("")}</div></section><h3 class="sec">${T("sec.all")}</h3>${items.map(r => row(r)).join("")}`;
  return items.map(r => row(r)).join("");
};

// ---------- mapa simulado (calles, manzanas, parques y agua en tonos cálidos apagados)
const MAP_SVG = (() => {
  let s = `<rect width="1000" height="800" class="m-land"/><path class="m-water" d="M1000 450C910 490 840 560 810 650 790 720 720 780 650 800H1000Z"/>`;
  const xs = [0, 150, 340, 520, 700, 880, 1000], ys = [0, 190, 340, 490, 650, 800];
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const x = xs[i] + 8, y = ys[j] + 8, w = xs[i + 1] - xs[i] - 16, h = ys[j + 1] - ys[j] - 16, k = (i * 7 + j * 3) % 5;
    if (k === 2) s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="m-park"/>`;
    else { s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="m-block"/>`; s += `<path d="M${x + w / 2} ${y}V${y + h}" class="m-alley"/>`; }
  }
  s += `<g class="m-major"><path d="M0 420C220 380 420 460 640 380S900 300 1000 330"/><path d="M380 0C400 220 330 420 420 800"/></g>`;
  s += `<g class="m-label"><text x="90" y="405">Rambla Muestra</text><text x="408" y="110" transform="rotate(88 408 110)">Passeig Inventat</text><text x="840" y="700">Port</text></g>`;
  return `<svg class="mapsvg" viewBox="0 0 1000 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${s}</svg>`;
})();
function pins(items) {
  return items.map(r => {
    const ok = r.ver?.state === "verified", sel = state.selected === r.id;
    return `<button class="pin ${ok ? "ver" : ""}" data-sel="${sel}" style="left:${r.x}%;top:${r.y}%" data-act="pin" data-id="${r.id}" aria-pressed="${sel}" aria-label="${esc(r.name)} · ${esc(T(ok ? "ver.verified" : "ver.unverified"))} · ${esc(T("lvl.s." + r.level))}${sel ? " · " + T("pin.sel") : ""}"><span class="pp">${ok ? seal(16) : ""}<b>${T("lvl.s." + r.level)}</b></span></button>`;
  }).join("");
}
function mapHTML(items) {
  const m = mode();
  return `<div class="map" id="map" tabindex="0" role="group" aria-label="${esc(T("map.label"))}">
    <div class="maplayer" id="maplayer" style="transform:translate(${state.pan.x}px,${state.pan.y}px) scale(${state.zoom});--z:${state.zoom}">${MAP_SVG}${m === "loading" || m === "error" ? "" : pins(items)}</div>
    <p class="mapsim">${T("map.sim")}</p>
    <div class="zoom"><button data-act="zoom-in" aria-label="${esc(T("map.zoomin"))}">${icon("plus", 20)}</button><button data-act="zoom-out" aria-label="${esc(T("map.zoomout"))}">${icon("minus", 20)}</button></div>
    <button class="here" data-act="searchhere" ${state.panned ? "" : "hidden"}>${T("search.here")}</button></div>`;
}

// ---------- buscador flotante + hoja de resultados
const suggestInner = () => `<li><button data-act="city" data-id="geo">${icon("navigation", 20)}${T("search.myloc")}</button></li>` +
  CITIES.filter(c => c.name.toLowerCase().includes(state.q.trim().toLowerCase())).map(c => `<li><button data-act="city" data-id="${c.id}">${icon("pin", 20)}<span>${c.name}<small>${c.sub}</small></span></button></li>`).join("");
function chipsHTML() {
  const qk = quick(), chip = (k, label, ic) => `<button data-act="q-${k}" aria-pressed="${qk === k}">${ic ? icon(ic, 17) : ""}${label}</button>`;
  return `<div class="chips" role="group" aria-label="${esc(T("filters"))}">${chip("all", T("filter.all"))}${chip("verified", T("filter.verified"), "shield")}${chip("protocol", T("filter.protocol"))}${chip("gf100", T("filter.gf100"))}</div>`;
}
function searchHTML() {
  const n = activeFilters();
  return `<div class="search"><form class="sbar" role="search" data-form="search">${icon("search", 20)}<input id="q" type="search" autocomplete="off" enterkeyhint="search" placeholder="${esc(T("search.ph"))}" value="${esc(state.q)}" aria-label="${esc(T("search.ph"))}">
    <button type="button" class="fbtn" data-act="filters" aria-haspopup="dialog" aria-label="${esc(T("filters"))}${n ? " · " + esc(T("filters.n", { n })) : ""}">${icon("sliders", 20)}${n ? `<b>${n}</b>` : ""}</button></form>
    <ul class="suggest" ${state.suggest ? "" : "hidden"}>${suggestInner()}</ul>${chipsHTML()}</div>`;
}
function sheetHTML(items) {
  const m = mode();
  const count = m === "loading" ? T("state.loading") : m === "error" ? T("state.error.title") : T("results.count", { n: items.length });
  return `<section class="sheet" id="sheet" aria-label="${esc(T("results.count", { n: items.length }))}">
    <div class="grab" data-drag><i></i></div>
    <div class="shead" data-drag><h2 aria-live="polite">${count}${m === "normal" ? `<small>${T("list.in", { city: cityName() })}</small>` : ""}</h2></div>
    <div class="list" id="list" aria-busy="${m === "loading"}">${listInner(items)}</div></section>`;
}
function previewHTML() {
  const r = state.selected && byId(state.selected); if (!r || desktop()) return "";
  return `<div class="preview"><button class="pv-open" data-act="open" data-id="${r.id}" aria-label="${esc(T("preview.open"))}: ${esc(r.name)}">${photo(r)}<span class="pv-t"><b class="name">${esc(r.name)}</b><span class="meta">${T("type." + r.type)} · ${distTxt(r)}</span>${safeLine(r)}</span></button><button class="pv-x" data-act="unselect" aria-label="${esc(T("close"))}">${icon("x", 20)}</button></div>`;
}
function filtersHTML() {
  const f = state.filters, cnt = p => RESTAURANTS.filter(r => passes(r, { ...f, ...p })).length;
  const radios = (act, opts, cur) => `<div class="radios" role="radiogroup">${opts.map(([v, label, c]) => `<button role="radio" aria-checked="${String(cur) === String(v)}" data-act="${act}" data-v="${v}"><span>${label}</span><em>${c}</em><i></i></button>`).join("")}</div>`;
  return `<div class="scrim" data-act="close-filters" ${state.filtersOpen ? "" : "hidden"}></div>
  <aside class="modal" id="filters" role="dialog" aria-modal="${state.filtersOpen}" aria-label="${esc(T("filters"))}" data-open="${state.filtersOpen}">
    <header><h2>${T("filters")}</h2><button class="icb" data-act="close-filters" aria-label="${esc(T("close"))}">${icon("x", 22)}</button></header>
    <div class="mbody">
      <h3>${T("filter.levelLabel")}</h3>${radios("set-level", [[0, T("filter.all"), cnt({ level: 0 })], [1, T("filter.options"), cnt({ level: 1 })], [2, T("filter.protocol"), cnt({ level: 2 })], [3, T("filter.gf100"), cnt({ level: 3 })]], f.level)}
      <h3>${T("filter.trustLabel")}</h3>${radios("set-trust", ["all", "verified", "declared", "reviews", "insufficient"].map(v => [v, T(v === "all" ? "filter.all" : "trust." + v), cnt({ trust: v })]), f.trust)}
      <h3>${T("filter.googleLabel")}</h3>${radios("set-google", [["all", T("filter.all"), cnt({ google: "all" })], ["mentions", T("filter.google.mentions"), cnt({ google: "mentions" })], ["none", T("filter.google.none"), cnt({ google: "none" })]], f.google)}
      <h3><label for="dist">${T("filter.distance")}</label> <output id="distout">${f.dist} km</output></h3><input id="dist" type="range" min="1" max="10" step="1" value="${f.dist}" data-act="set-dist">
    </div>
    <footer><button class="btn line" data-act="clear">${T("filter.clear")}</button><button class="btn solid" data-act="close-filters">${T("filter.show", { n: visible().length })}</button></footer></aside>`;
}
function explore() {
  const items = visible();
  return `<div class="explore" data-sel="${!!state.selected}">${mapHTML(items)}${searchHTML()}${sheetHTML(items)}${previewHTML()}${filtersHTML()}</div>`;
}

// ---------- ficha
const ticks = n => `<span class="ticks" aria-hidden="true">${[1, 2, 3].map(i => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span>`;
function detail(r) {
  const s = r.ver?.state, fmt = d => fmtDate(state.lang, d), n = r.photo ? Math.max(1, r.photos) : 1;
  let head, sub;
  if (s === "verified") { head = `<span class="dsh ok">${seal(34)}<h2>${T("trust.verified")}</h2></span>`; sub = T("review.verified", { date: fmt(r.ver.at), until: fmt(r.ver.until) }) + (r.expiring ? ` · <b class="amber">${T("review.expiring", { days: r.expiring })}</b>` : ""); }
  else if (s === "review_due" || s === "expired") { head = `<span class="dsh warn">${icon("clock", 32)}<h2>${T("ver." + s)}</h2></span>`; sub = T("review." + s, { date: fmt(r.ver.at) }); }
  else { head = `<span class="dsh none"><svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.7"/></svg><h2>${T("ver.unverified")}</h2></span>`; sub = T("review.none"); }
  const gal = Array.from({ length: n }, (_, i) => `<div class="gi">${photo(r, i + 1, "big")}</div>`).join("");
  return `<article class="detail ${state.enter ? "enter" : ""}" id="detail" aria-label="${esc(r.name)}">
    <div class="dmedia"><div class="gal" id="gal" tabindex="0" role="group" aria-label="${esc(T("gallery.aria", { name: r.name }))}">${gal}</div>
      <div class="dtop"><button class="rb" data-act="back" aria-label="${esc(T("back"))}">${icon("left", 22)}</button>${favBtn(r, "rb")}</div>
      ${n > 1 ? `<span class="count" id="gcount">${T("detail.photo", { i: 1, n })}</span>` : ""}</div>
    <div class="dbody">
      <header class="dh"><p class="meta">${T("type." + r.type)} · ${distTxt(r)}</p><h1>${esc(r.name)}</h1><p class="addr">${esc(r.address)}</p></header>
      <section class="dsafe" id="safety" aria-labelledby="h-safe"><h2 class="sr" id="h-safe">${T("detail.safety")}</h2>${head}<p class="dsub">${sub}</p>
        <dl class="facts"><div><dt>${T("detail.declared")}</dt><dd><span class="lvl">${ticks(r.level)}<b>${T("lvl." + r.level)}</b></span><span>${T("lvl.d." + r.level)}</span></dd></div>
        <div><dt>${T("detail.protocols")}</dt><dd>${r.protocols.length ? `<ul>${r.protocols.map(p => `<li>${icon("check", 18)}${T("protocol." + p)}</li>`).join("")}</ul><span class="mut">${T("protocol.declaredby")}</span>` : `<span class="mut">${T("protocol.none")}</span>`}</dd></div>
        ${r.caution ? `<div class="warnrow" role="note"><dt>${T("detail.notice")}</dt><dd>${icon("alert", 20)}<span>${T("warning." + r.caution)}</span></dd></div>` : ""}</dl>
        <p class="legal">${T("safety.note")}</p></section>
      <section class="dsec"><h2>${T("detail.evidence")}</h2>${r.evidence.length ? `<ul class="ev">${r.evidence.map(e => `<li><span><b>${T("evidence." + e.kind)}</b><time>${fmt(e.at)}</time></span><span>${esc(e.note)}</span></li>`).join("")}</ul>` : `<p class="mut">${T("evidence.none")}</p>`}</section>
      <section class="dsec"><h2>${T("detail.reviews")}</h2><p class="mut">${T("detail.reviews.note")}</p><p class="soon">${T("doc.soon")}</p></section>
      <section class="dsec"><h2>${T("detail.contact")}</h2><ul class="contact"><li>${icon("pin", 20)}<span>${esc(r.address)}</span></li>${r.phone ? `<li>${icon("phone", 20)}<a href="#" data-act="noop">${esc(r.phone)}</a></li>` : ""}${r.web ? `<li>${icon("globe", 20)}<a href="#" data-act="noop">${esc(r.web)}</a></li>` : ""}</ul>
        <button class="textbtn" data-act="report">${icon("flag", 18)}${T("detail.report")}</button></section>
    </div>
    <div class="dbar"><a class="btn solid" href="#" data-act="noop">${icon("navigation", 20)}${T("detail.directions")}</a>${r.phone ? `<a class="btn line sq" href="#" data-act="noop" aria-label="${esc(T("detail.call"))}">${icon("phone", 22)}</a>` : ""}</div></article>`;
}

// ---------- otras pantallas (propuestas de diseño donde no existen aún)
const tag = () => `<p class="dtag">${icon("sparkle", 15)}${T("design.proposal")}</p>`;
const field = (id, label, type = "text", extra = "") => `<label class="field" for="${id}"><span>${label}</span><input id="${id}" type="${type}" ${extra}></label>`;
const sentMsg = () => (state.sent ? `<p class="sent" role="status">${icon("check", 18)}${T("sent")}</p>` : "");
const wordmark = (big) => `<span class="wm ${big ? "big" : ""}">${seal(big ? 40 : 26)}<b>safebite</b></span>`;
const pages = {
  login: () => `<div class="page narrow"><div class="auth">${wordmark(true)}<h1>${T("login.title")}</h1><p class="lead">${T("login.sub")}</p>
    <form class="form" data-form="login">${field("em", T("login.email"), "email", 'autocomplete="email" placeholder="nombre@ejemplo.com"')}<button class="btn solid" type="submit">${T("login.magic")}</button></form>
    <p class="or"><span>${T("login.or")}</span></p><button class="btn line" data-act="noop">${icon("globe", 20)}${T("login.google")}</button>${sentMsg()}
    <p class="alt">${T("login.noaccount")} <button class="textbtn" data-act="go" data-v="register">${T("register.create")}</button></p></div></div>`,
  register: () => `<div class="page narrow"><div class="auth">${tag()}${wordmark(true)}<h1>${T("register.title")}</h1><p class="lead">${T("login.sub")}</p>
    <form class="form" data-form="register">${field("nm", T("register.name"), "text", 'autocomplete="name"')}${field("em", T("login.email"), "email", 'autocomplete="email"')}<button class="btn solid" type="submit">${T("register.create")}</button></form>${sentMsg()}
    <p class="alt">${T("register.have")} <button class="textbtn" data-act="go" data-v="login">${T("login.title")}</button></p></div></div>`,
  onboarding: () => { const i = Math.min(state.onb, 2); return `<div class="page narrow onb">${tag()}<button class="textbtn skip" data-act="onb-skip">${T("onb.skip")}</button>
    <div class="onbmark">${seal(88)}</div><h1>${T(`onb.${i + 1}.title`)}</h1><p class="lead">${T(`onb.${i + 1}.text`)}</p>
    <div class="dots" role="img" aria-label="${i + 1} / 3">${[0, 1, 2].map(j => `<i class="${j === i ? "on" : ""}"></i>`).join("")}</div>
    <button class="btn solid" data-act="${i === 2 ? "onb-skip" : "onb-next"}">${T(i === 2 ? "onb.start" : "onb.next")}</button></div>`; },
  favorites: () => { const list = RESTAURANTS.filter(r => state.fav.has(r.id)); return `<div class="page wide">${tag()}<h1>${T("favs.title")}</h1>${list.length ? `<p class="lead">${T("fav.count", { n: list.length })}</p><div class="grid">${list.map(row).join("")}</div>` : `<div class="state"><h3>${T("favs.empty")}</h3><p>${T("favs.hint")}</p><button class="btn solid" data-act="go" data-v="explore">${T("favs.explore")}</button></div>`}</div>`; },
  propose: () => `<div class="page narrow"><h1>${T("propose.title")}</h1><p class="lead">${T("propose.note")}</p><form class="form" data-form="propose">${field("pn", T("propose.name"), "text", "required")}${field("pa", T("propose.address"), "text", 'autocomplete="street-address"')}
    <label class="field"><span>${T("propose.type")}</span><select>${["restaurant", "bakery", "cafe", "pizzeria", "tapas", "icecream", "grill"].map(x => `<option>${T("type." + x)}</option>`).join("")}</select></label>
    <fieldset class="field"><legend>${T("propose.level")}</legend><div class="radios" role="radiogroup">${[1, 2, 3].map(l => `<button type="button" role="radio" aria-checked="${l === 1}" data-act="noop"><span>${T("lvl.s." + l)}</span><i></i></button>`).join("")}</div></fieldset>
    ${field("pl", T("propose.link"), "url", 'placeholder="https://"')}<label class="field"><span>${T("propose.notes")}</span><textarea rows="3"></textarea></label><button class="btn solid" type="submit">${T("propose.send")}</button></form>${sentMsg()}</div>`,
  report: () => { const r = byId(state.id) ?? RESTAURANTS[0]; return `<div class="page narrow"><button class="textbtn back" data-act="back">${icon("left", 18)}${T("back")}</button><h1>${T("report.title")}</h1><p class="lead">${esc(r.name)}</p>
    <p class="urgent" role="note">${icon("alert", 20)}${T("report.urgent")}</p><form class="form" data-form="report"><fieldset class="field"><legend>${T("report.what")}</legend><div class="radios" role="radiogroup">${["info", "closed", "cross", "other"].map((o, i) => `<button type="button" role="radio" aria-checked="${i === 0}" data-act="noop"><span>${T("report.opt." + o)}</span><i></i></button>`).join("")}</div></fieldset>
    <label class="field"><span>${T("report.details")}</span><textarea rows="4"></textarea></label><button class="btn solid" type="submit">${T("report.send")}</button></form>${sentMsg()}</div>`; },
  profile: () => `<div class="page narrow">${tag()}<h1>${T("profile.title")}</h1><p class="lead">${T("user.guest")}</p>
    <label class="field"><span>${T("profile.lang")}</span><select data-sel="lang">${LANGS.map(([c, n]) => `<option value="${c}" ${c === state.lang ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    <ul class="menu"><li><button data-act="go" data-v="favorites"><span>${T("profile.saved")}</span><em>${state.fav.size}</em>${icon("right", 18)}</button></li><li><button data-act="go" data-v="propose"><span>${T("profile.proposals")}</span>${icon("right", 18)}</button></li><li><button data-act="noop"><span>${T("profile.privacy")}</span>${icon("right", 18)}</button></li><li><button data-act="go" data-v="admin"><span>${T("profile.admin")}</span>${icon("right", 18)}</button></li></ul>
    <button class="btn line" data-act="go" data-v="login">${T("profile.signin")}</button></div>`,
  admin: () => `<div class="page wide">${tag()}<h1>${T("admin.title")}</h1><p class="lead">${T("admin.stat.queue")}: ${ADMIN_QUEUE.length} · ${T("admin.stat.reports")}: 1 · ${T("admin.stat.expiring")}: 1</p>
    <h2 class="h2">${T("admin.queue")}</h2><ul class="queue">${ADMIN_QUEUE.map(q => `<li><div><b class="name">${esc(q.name)}</b><span class="meta">${T("type." + q.type)} · ${T("admin.kind." + q.kind)} · ${T("days", { n: q.age })}</span></div><span class="st ${q.state}">${T("admin.state." + q.state)}</span><button class="btn line sm" data-act="noop">${T("admin.open")}</button></li>`).join("")}</ul></div>`,
};

// ---------- estructura
const NAV = [["explore", "compass", "nav.explore"], ["favorites", "heart", "nav.favs"], ["propose", "plus", "nav.propose"], ["profile", "user", "nav.profile"]];
const navKey = s => (s === "detail" || s === "report" ? (state.prev === "favorites" ? "favorites" : "explore") : ["login", "register", "onboarding", "admin"].includes(s) ? "profile" : s);
const nav = () => `<nav class="nav" aria-label="${esc(T("nav.aria"))}"><span class="rail-logo">${seal(30)}</span>${NAV.map(([s, ic, k]) => `<button data-act="go" data-v="${s}" ${navKey(state.screen) === s ? 'aria-current="page"' : ""}>${icon(ic, 24)}<span>${T(k)}</span></button>`).join("")}</nav>`;
function protobar() {
  if (!state.bar) return "";
  return `<div class="protobar" role="region" aria-label="prototype"><span><b>safebite</b> · ${T("proto.sim")}</span>
    <label>${T("proto.go")}<select data-sel="screen">${SCREENS.map(s => `<option value="${s}" ${s === state.screen ? "selected" : ""}>${T("scr." + s)}</option>`).join("")}</select></label>
    <label>${T("proto.states")}<select data-sel="mode">${["normal", "loading", "empty", "error"].map(m => `<option value="${m}" ${m === state.mode ? "selected" : ""}>${T("proto." + m)}</option>`).join("")}</select></label>
    <label>${T("profile.lang")}<select data-sel="lang">${LANGS.map(([c, n]) => `<option value="${c}" ${c === state.lang ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    <label>Color<select data-sel="brand">${Object.entries(BRANDS).map(([k, v]) => `<option value="${k}" ${k === brandKey ? "selected" : ""}>${v[2]}</option>`).join("")}</select></label></div>`;
}
const isMapScreen = () => state.screen === "explore" || state.screen === "detail";
function render() {
  const app = document.getElementById("app"), list = app.querySelector("#list"), lt = list?.scrollTop ?? 0, pg = app.querySelector(".pagewrap")?.scrollTop ?? 0, keep = document.activeElement?.id === "q";
  root.lang = state.lang;
  let body;
  if (isMapScreen()) body = explore() + (state.screen === "detail" ? detail(byId(state.id) ?? RESTAURANTS[0]) : "");
  else body = `<div class="pagewrap">${(pages[state.screen] ?? pages.login)()}</div>`;
  app.innerHTML = `<a class="skip" href="#stage">${T("skip")}</a>${protobar()}<div class="shell" data-screen="${state.screen}">${nav()}<main id="stage" class="stage" tabindex="-1">${body}</main></div>`;
  const l2 = app.querySelector("#list"); if (l2) l2.scrollTop = lt; const p2 = app.querySelector(".pagewrap"); if (p2) p2.scrollTop = pg;
  if (keep) { const q = app.querySelector("#q"); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }
  state.enter = false; applyDetent(false);
  const g = document.getElementById("gal"); if (g) g.addEventListener("scroll", () => { const n = g.children.length, i = Math.round(g.scrollLeft / g.clientWidth) + 1, c = document.getElementById("gcount"); if (c) c.textContent = T("detail.photo", { i: Math.min(i, n), n }); }, { passive: true });
}
const root = document.documentElement;

// ---------- hoja inferior: sigue el dedo 1:1, se interrumpe a mitad y encaja con la velocidad
function metrics() { const st = document.getElementById("stage")?.clientHeight ?? 700, sh = st - 112; return { sh, full: 0, half: Math.max(0, sh - Math.round(st * .5)), peek: sh - 96, hidden: sh + 6 }; }
function applyDetent(animate) {
  const sheet = document.getElementById("sheet"); if (!sheet) return;
  if (desktop()) { sheet.style.transform = ""; sheet.style.paddingBottom = ""; return; }
  const m = metrics(), d = state.selected && state.detent !== "full" ? "hidden" : state.detent, y = m[d];
  sheet.style.transition = animate ? "transform .42s cubic-bezier(.32,.72,0,1)" : "none"; sheet.style.transform = `translateY(${y}px)`; sheet.style.paddingBottom = `${Math.max(0, y)}px`; sheet.dataset.d = d;
  sheet.querySelector(".list").style.overflowY = d === "peek" || d === "hidden" ? "hidden" : "auto";
}
function setDetent(d) { state.detent = d; applyDetent(true); }
let drag = null;
document.addEventListener("pointerdown", e => {
  const h = e.target.closest("[data-drag]"); if (h && !desktop()) {
    const sheet = document.getElementById("sheet"), y0 = new DOMMatrix(getComputedStyle(sheet).transform).m42; sheet.style.transition = "none"; sheet.style.transform = `translateY(${y0}px)`;
    drag = { k: "sheet", sheet, y0, sy: e.clientY, last: [{ t: performance.now(), y: e.clientY }], moved: false }; h.setPointerCapture?.(e.pointerId); return;
  }
  const map = e.target.closest(".map"); if (map && !e.target.closest("button")) { drag = { k: "map", x: e.clientX, y: e.clientY, px: state.pan.x, py: state.pan.y, moved: false }; map.setPointerCapture?.(e.pointerId); }
});
document.addEventListener("pointermove", e => {
  if (!drag) return;
  if (drag.k === "sheet") { const m = metrics(); let y = drag.y0 + e.clientY - drag.sy; if (y < 0) y = y / 3; y = Math.min(y, m.peek + 40); drag.moved = true; drag.sheet.style.transform = `translateY(${y}px)`; drag.cur = y; drag.last.push({ t: performance.now(), y: e.clientY }); drag.last = drag.last.slice(-5); }
  else { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true; state.pan = { x: drag.px + dx, y: drag.py + dy }; const l = document.getElementById("maplayer"); if (l) l.style.transform = `translate(${state.pan.x}px,${state.pan.y}px) scale(${state.zoom})`; }
});
document.addEventListener("pointerup", () => {
  if (!drag) return; const d = drag; drag = null;
  if (d.k === "sheet" && d.moved) {
    const f = d.last[0], l = d.last[d.last.length - 1], v = (l.y - f.y) / Math.max(1, l.t - f.t), m = metrics(), proj = (d.cur ?? d.y0) + v * 220;
    state.selected = null; state.detent = ["full", "half", "peek"].reduce((a, k) => (Math.abs(m[k] - proj) < Math.abs(m[a] - proj) ? k : a), "half"); applyDetent(true); const pv = document.querySelector(".preview"); if (pv) pv.remove();
  }
  if (d.moved) { if (d.k === "map") { state.panned = true; document.querySelector(".here")?.removeAttribute("hidden"); } document.addEventListener("click", ev => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true }); }
});

// ---------- acciones
function favUpdate(id) { document.querySelectorAll(`.fav[data-id="${id}"]`).forEach(b => { const on = state.fav.has(id); b.setAttribute("aria-pressed", on); b.querySelector("svg")?.classList.toggle("fill", on); }); if (state.screen === "favorites" || state.screen === "profile") render(); }
function simulateLoad(ms = 900) { state.busy = true; state.panned = false; render(); setTimeout(() => { state.busy = false; render(); }, ms); }
function go(screen, extra = {}) {
  if (screen === "report") state.prev = state.screen; else if (screen !== state.screen && state.screen !== "report") state.prev = state.screen;
  Object.assign(state, { screen, sent: "", filtersOpen: false, suggest: false }, extra); render(); document.getElementById("stage")?.focus({ preventScroll: true });
}
document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]"); if (!el) { if (state.suggest && !e.target.closest(".search")) { state.suggest = false; render(); } return; }
  const act = el.dataset.act, id = el.dataset.id, v = el.dataset.v;
  if (act === "noop") { e.preventDefault(); return; }
  if (act === "go") return go(v);
  if (act === "open") { state.selected = id; state.enter = true; return go("detail", { id }); }
  if (act === "back") return go(state.screen === "report" ? "detail" : state.screen === "detail" ? (state.prev === "favorites" ? "favorites" : "explore") : state.prev || "explore");
  if (act === "fav") { const k = id || state.id; state.fav.has(k) ? state.fav.delete(k) : state.fav.add(k); return favUpdate(k); }
  if (act === "filters") { state.filtersOpen = true; render(); document.querySelector("#filters .icb")?.focus(); return; }
  if (act === "close-filters") { state.filtersOpen = false; return render(); }
  if (act === "clear") { state.filters = { level: 0, trust: "all", google: "all", dist: 10 }; return render(); }
  if (act === "q-all") { state.filters.level = 0; state.filters.trust = "all"; return render(); }
  if (act === "q-verified") { state.filters.level = 0; state.filters.trust = "verified"; return render(); }
  if (act === "q-protocol") { state.filters.level = 2; state.filters.trust = "all"; return render(); }
  if (act === "q-gf100") { state.filters.level = 3; state.filters.trust = "all"; return render(); }
  if (act === "set-level") { state.filters.level = Number(v); return render(); }
  if (act === "set-trust") { state.filters.trust = v; return render(); }
  if (act === "set-google") { state.filters.google = v; return render(); }
  if (act === "city") { state.city = v === "geo" ? "tarragona" : v; state.q = v === "geo" ? "" : cityName(); state.suggest = false; state.pan = { x: 0, y: 0 }; state.zoom = 1; return simulateLoad(); }
  if (act === "searchhere" || act === "retry") { if (act === "retry") state.mode = "normal"; return simulateLoad(); }
  if (act === "pin") { state.selected = state.selected === id ? null : id; if (state.selected && desktop()) state.detent = "half"; render(); document.querySelector(`.row[data-id="${id}"]`)?.scrollIntoView?.({ block: "nearest" }); return; }
  if (act === "unselect") { state.selected = null; state.detent = "half"; return render(); }
  if (act === "zoom-in" || act === "zoom-out") { state.zoom = Math.max(.8, Math.min(2.2, state.zoom + (act === "zoom-in" ? .25 : -.25))); state.panned = true; return render(); }
  if (act === "onb-next") { state.onb++; return render(); }
  if (act === "onb-skip") { state.onb = 0; return go("explore"); }
});
document.addEventListener("input", e => {
  if (e.target.id === "q") { state.q = e.target.value; state.suggest = true; const u = document.querySelector(".suggest"); if (u) { u.hidden = false; u.innerHTML = suggestInner(); } }
  if (e.target.dataset?.act === "set-dist") { state.filters.dist = Number(e.target.value); document.getElementById("distout").textContent = e.target.value + " km"; }
});
document.addEventListener("change", e => {
  if (e.target.dataset?.act === "set-dist") return render();
  const s = e.target.dataset?.sel; if (!s) return;
  if (s === "lang") { state.lang = e.target.value; return render(); } if (s === "mode") { state.mode = e.target.value; return render(); } if (s === "screen") return go(e.target.value);
  if (s === "brand") { const u = new URL(location.href); u.searchParams.set("brand", e.target.value); location.href = u; }
});
document.addEventListener("focusin", e => { if (e.target.id === "q" && !state.suggest) { state.suggest = true; const u = document.querySelector(".suggest"); if (u) { u.hidden = false; u.innerHTML = suggestInner(); } } });
document.addEventListener("submit", e => { e.preventDefault(); const f = e.target.dataset.form; if (f === "search") { const c = CITIES.find(c => c.name.toLowerCase().includes(state.q.trim().toLowerCase())); state.suggest = false; if (c) { state.city = c.id; state.q = c.name; } return simulateLoad(); } state.sent = f; render(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") { if (state.filtersOpen) { state.filtersOpen = false; render(); } else if (state.suggest) { state.suggest = false; render(); } else if (state.screen === "detail") go("explore"); } });
addEventListener("resize", () => applyDetent(false));
render();
window.__sb = { state, render, go };
