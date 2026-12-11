// Concepto C · MERCADO — descubrimiento como revista de bloques de color a pantalla completa (feed vertical), tono cercano y optimista.
import { start } from "../shared/engine.js";
const COLORS = ["forest", "cobalt", "plum", "teal", "ink"];
const col = (H, r) => COLORS[H.RESTAURANTS.findIndex(x => x.id === r.id) % COLORS.length];
const slide = (H, r, i) => `<article class="mk-slide c-${col(H, r)}"><div class="mk-inner">
  <button class="mk-arch" data-act="open" data-id="${r.id}" aria-label="${H.esc(r.name)}">${H.photo(r, 1)}</button>
  <div class="mk-txt"><p class="mk-k"><span>${String(i + 1).padStart(2, "0")}</span>${H.T("type." + r.type)} · ${H.distTxt(r)}</p><h2><button data-act="open" data-id="${r.id}">${H.esc(r.name)}</button></h2>${H.safeLine(r, 18)}
  <div class="mk-act"><button class="mk-go" data-act="open" data-id="${r.id}">${H.T("detail.about")}${H.icon("right", 18)}</button>${H.favBtn(r, "mk-fav")}</div></div></div></article>`;
function explore(H) {
  const { state: s, T, esc } = H, items = H.visible(), map = s.view === "map", n = H.activeFilters();
  if (items.length && !items.some(r => r.id === s.selected)) s.selected = items[0].id;
  const sel = H.byId(s.selected);
  return `<div class="mk" data-view="${s.view}">
   <header class="mk-bar"><div class="mk-seg" role="group" aria-label="${esc(T("view.mapbtn"))}"><button data-act="view" data-v="list" aria-pressed="${!map}">${T("nav.explore")}</button><button data-act="view" data-v="map" aria-pressed="${map}">${T("view.mapbtn")}</button></div>
     <button class="mk-filter" data-act="filters" aria-haspopup="dialog" aria-label="${esc(T("filters"))}${n ? " · " + esc(T("filters.n", { n })) : ""}">${H.icon("sliders", 20)}${n ? `<b>${n}</b>` : ""}</button></header>
   <div class="mk-feed" data-keepscroll>
     <section class="mk-cover"><div class="mk-cin">${H.wordmark(false)}<h1>${T("hero.title")}</h1><p>${T("hero.sub")}</p>${H.searchForm("mk-search")}${H.chipsRow("mk-chips")}
       <div class="mk-hero"><div class="mk-harch"><img src="../assets/photos/h-travel.jpg" alt=""><span class="ph-cap">${T("photo.ill")}</span></div><p class="mk-hint">${H.icon("down", 18)}${T("feed.hint")}</p></div></div></section>
     ${H.stateOr(items, () => items.map((r, i) => slide(H, r, i)).join(""))}
   </div>
   <div class="mk-mapwrap">${H.mapHTML(items, (r, sl) => `<span class="mk-pin c-${col(H, r)} ${sl ? "sel" : ""}">${sl ? `<b>${esc(r.name)}</b>` : ""}</span>`)}
     <div class="mk-mtop">${H.searchForm("mk-search")}${H.chipsRow("mk-chips")}</div>
     ${sel && items.includes(sel) ? `<article class="mk-prev c-${col(H, sel)}"><button class="mk-pth" data-act="open" data-id="${sel.id}" aria-label="${esc(sel.name)}">${H.photo(sel, 1)}</button><div><p class="mk-k">${T("type." + sel.type)} · ${H.distTxt(sel)}</p><h3><button data-act="open" data-id="${sel.id}">${esc(sel.name)}</button></h3>${H.safeLine(sel, 16)}</div><button class="icb" data-act="unselect" aria-label="${esc(T("close"))}">${H.icon("x", 20)}</button></article>` : ""}</div>
  </div>`;
}
function detail(H, r) {
  const { T, esc, state } = H, v = H.verStatus(r), g = H.gallery(r), c = col(H, r);
  return `<div class="mk-detail c-${c} ${state.enter ? "enter" : ""}" data-keepscroll role="region" aria-label="${esc(r.name)}">
   <div class="mk-dtop"><button class="mk-round" data-act="back" aria-label="${esc(T("back"))}">${H.icon("left", 22)}</button>${H.favBtn(r, "mk-round")}</div>
   <div class="mk-dhead"><div class="mk-darch">${g.html}</div><div class="mk-dtxt"><p class="mk-k">${T("type." + r.type)} · ${H.distTxt(r)}</p><h1>${esc(r.name)}</h1>${H.safeLine(r, 20)}</div></div>
   <div class="mk-paper"><div class="mk-pcols">
     <section class="mk-block"><h2>${T("detail.verif")}</h2><div class="mk-ver ${v.cls}">${v.ic}<div><b>${v.title}</b><p>${v.sub}</p></div></div></section>
     <section class="mk-block"><h2>${T("detail.safety")}</h2>${H.factsHTML(r)}</section>
     <section class="mk-block"><h2>${T("detail.evidence")}</h2>${H.evidenceHTML(r)}</section>
     <section class="mk-block"><h2>${T("detail.reviews")}</h2>${H.reviewsHTML()}</section>
     <section class="mk-block"><h2>${T("detail.contact")}</h2>${H.contactHTML(r)}</section></div>${H.legal()}</div>${H.barHTML(r)}</div>`;
}
start({ id: "mercado", name: "Mercado", wordmark: "GluHere", stroke: 1.9, view: "list", navIcon: 22, card: (H, r) => `<article class="mk-gcard c-${col(H, r)}"><button class="mk-arch" data-act="open" data-id="${r.id}" aria-label="${H.esc(r.name)}">${H.photo(r, 1)}</button><h3><button data-act="open" data-id="${r.id}">${H.esc(r.name)}</button></h3>${H.safeLine(r, 16)}${H.favBtn(r, "mk-fav")}</article>`, explore, detail });
