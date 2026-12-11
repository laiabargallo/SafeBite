// Concepto A · NORTE — diario editorial escandinavo. Lista primero, mapa como segunda vista.
import { start } from "../shared/engine.js";
const card = (H, r, kind = "") => `<article class="nr-card ${kind}"><button class="nr-open" data-act="open" data-id="${r.id}" aria-label="${H.esc(r.name)}">${H.photo(r, 1)}</button><div class="nr-meta"><div class="nr-row"><div><p class="nr-kicker">${H.T("type." + r.type)} · ${H.distTxt(r)}</p><h3><button data-act="open" data-id="${r.id}">${H.esc(r.name)}</button></h3></div>${H.favBtn(r)}</div>${H.safeLine(r)}</article>`;
const rowItem = (H, r) => `<article class="nr-line"><div class="nr-lt"><p class="nr-kicker">${H.T("type." + r.type)} · ${H.distTxt(r)}</p><h3><button data-act="open" data-id="${r.id}">${H.esc(r.name)}</button></h3>${H.safeLine(r, 16)}</div><button class="nr-th" data-act="open" data-id="${r.id}" aria-label="${H.esc(r.name)}">${H.photo(r, 1)}</button>${H.favBtn(r)}</article>`;
function journal(H, items) {
  if (!items.length) return "";
  const [a, b, c, ...rest] = items;
  return `<div class="nr-journal">${card(H, a, "feature")}${b ? `<div class="nr-pair">${card(H, b, "pair")}${c ? card(H, c, "pair off") : ""}</div>` : ""}${rest.length ? `<h2 class="nr-h2">${H.T("sec.all")}</h2><div class="nr-lines">${rest.map(r => rowItem(H, r)).join("")}</div>` : ""}</div>`;
}
const pinHTML = (r, sel) => `<span class="nr-pin ${sel ? "sel" : ""}"><i></i>${sel ? `<b>${r.name}</b>` : ""}</span>`;
function explore(H) {
  const { state: s, T, esc } = H, items = H.visible(), map = s.view === "map", sel = s.selected && H.byId(s.selected);
  return `<div class="nr" data-view="${s.view}">
  <section class="nr-list" data-keepscroll>
    <header class="nr-head"><div class="nr-top">${H.wordmark(false)}<span class="nr-city">${H.icon("pin", 16)}${esc(H.cityName())}</span></div>
      <h1 class="nr-title">${T("hero.title")}</h1><p class="nr-sub">${T("hero.sub")}</p>
      ${H.searchForm("nr-search")}${H.chipsRow("nr-chips")}</header>
    <div class="nr-body">${H.stateOr(items, () => `<p class="nr-count">${T("results.count", { n: items.length })}</p>${journal(H, items)}`)}</div>
  </section>
  <section class="nr-mapwrap">${H.mapHTML(items, nrPin)}
    <div class="nr-mapsearch">${H.searchForm("nr-search")}${H.chipsRow("nr-chips")}</div>
    ${sel && items.includes(sel) ? `<article class="nr-prev"><button class="nr-pth" data-act="open" data-id="${sel.id}" aria-label="${esc(sel.name)}">${H.photo(sel, 1)}</button><div><p class="nr-kicker">${T("type." + sel.type)} · ${H.distTxt(sel)}</p><h3><button data-act="open" data-id="${sel.id}">${esc(sel.name)}</button></h3>${H.safeLine(sel, 16)}</div><button class="icb" data-act="unselect" aria-label="${esc(T("close"))}">${H.icon("x", 20)}</button></article>` : ""}
  </section>
  <button class="nr-toggle" data-act="view" data-v="${map ? "list" : "map"}">${H.icon(map ? "list" : "map", 18)}${T(map ? "view.listbtn" : "view.mapbtn")}</button>
  </div>`;
}
const nrPin = (r, sel) => pinHTML(r, sel);
function detail(H, r) {
  const { T, esc, state } = H, v = H.verStatus(r), g = H.gallery(r);
  return `<div class="nr-detail ${state.enter ? "enter" : ""}" data-keepscroll role="region" aria-label="${esc(r.name)}">
   <div class="nr-dgrid"><div class="nr-dmedia"><div class="nr-gal">${g.html}</div>
     <div class="nr-dtop"><button class="nr-round" data-act="back" aria-label="${esc(T("back"))}">${H.icon("left", 22)}</button>${H.favBtn(r, "nr-round")}</div></div>
   <div class="nr-dtext"><p class="nr-kicker">${T("type." + r.type)} · ${H.distTxt(r)}</p><h1>${esc(r.name)}</h1>${H.safeLine(r, 18)}
     <section class="nr-sec"><h2><span>01</span>${T("detail.verif")}</h2><div class="nr-ver ${v.cls}">${v.ic}<div><b>${v.title}</b><p>${v.sub}</p></div></div></section>
     <section class="nr-sec"><h2><span>02</span>${T("detail.safety")}</h2>${H.factsHTML(r)}</section>
     <section class="nr-sec"><h2><span>03</span>${T("detail.evidence")}</h2>${H.evidenceHTML(r)}</section>
     <section class="nr-sec"><h2><span>04</span>${T("detail.reviews")}</h2>${H.reviewsHTML()}</section>
     <section class="nr-sec"><h2><span>05</span>${T("detail.contact")}</h2>${H.contactHTML(r)}</section>
     ${H.legal()}</div></div>${H.barHTML(r)}</div>`;
}
start({ id: "norte", name: "Norte", wordmark: "GluHere", stroke: 1.5, card: (H, r) => card(H, r, "pair"), explore, detail });
