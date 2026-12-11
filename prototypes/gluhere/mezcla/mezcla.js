// Concepto D · MEZCLA (C Mercado + B Ruta): identidad y bloques de color de Mercado, mapa protagonista y carrusel sincronizado de Ruta.
import { start } from "../shared/engine.js";
const COLORS = ["forest", "cobalt", "plum", "teal", "ink"];
const col = (H, r) => COLORS[H.RESTAURANTS.findIndex(x => x.id === r.id) % COLORS.length];
const card = (H, r, sel) => `<article class="mz-card c-${col(H, r)} ${sel ? "on" : ""}" data-id="${r.id}"><button class="mz-th" data-act="open" data-id="${r.id}" aria-label="${H.esc(r.name)}">${H.photo(r, 1)}</button><div class="mz-tx"><p class="mk-k">${H.T("type." + r.type)} · ${H.distTxt(r)}</p><h3><button data-act="open" data-id="${r.id}">${H.esc(r.name)}</button></h3>${H.safeLine(r, 16)}</div>${H.favBtn(r, "mk-fav mz-fav")}</article>`;
const slide = (H, r, i) => `<article class="mk-slide c-${col(H, r)}"><div class="mk-inner"><button class="mk-arch" data-act="open" data-id="${r.id}" aria-label="${H.esc(r.name)}">${H.photo(r, 1)}</button><div class="mk-txt"><p class="mk-k"><span>${String(i + 1).padStart(2, "0")}</span>${H.T("type." + r.type)} · ${H.distTxt(r)}</p><h2><button data-act="open" data-id="${r.id}">${H.esc(r.name)}</button></h2>${H.safeLine(r, 18)}<div class="mk-act"><button class="mk-go" data-act="open" data-id="${r.id}">${H.T("detail.about")}${H.icon("right", 18)}</button>${H.favBtn(r, "mk-fav")}</div></div></div></article>`;
const pinHTML = (H, r, sl) => `<span class="mz-pin c-${col(H, r)} ${sl ? "sel" : ""}">${r.dist.toFixed(1)}<small>km</small></span>`;
function explore(H) {
  const { state: s, T, esc } = H, items = H.visible(), list = s.view === "list", n = H.activeFilters(), m = H.mode();
  if (items.length && !items.some(r => r.id === s.selected)) s.selected = items[0].id;
  return `<div class="mk mz" data-view="${s.view}">
   <header class="mk-bar"><div class="mk-seg" role="group" aria-label="${esc(T("view.mapbtn"))}"><button data-act="view" data-v="map" aria-pressed="${!list}">${T("view.mapbtn")}</button><button data-act="view" data-v="list" aria-pressed="${list}">${T("view.listbtn")}</button></div>
     <button class="mk-filter" data-act="filters" aria-haspopup="dialog" aria-label="${esc(T("filters"))}${n ? " · " + esc(T("filters.n", { n })) : ""}">${H.icon("sliders", 20)}${n ? `<b>${n}</b>` : ""}</button></header>
   <div class="mz-mapwrap">${H.mapHTML(items, (r, sl) => pinHTML(H, r, sl))}</div>
   <div class="mk-mtop mz-top">${H.searchForm("mk-search")}${H.chipsRow("mk-chips")}</div>
   <div class="mz-railwrap">${m === "normal" ? `<div class="mz-rail" id="rail" tabindex="0" role="group" aria-label="${esc(T("results.count", { n: items.length }))}">${items.map(r => card(H, r, r.id === s.selected)).join("")}</div>` : `<div class="mz-railstate">${H.stateOr(items, () => "")}</div>`}</div>
   <div class="mz-panel" data-keepscroll><div class="mz-phead"><h1>${T("hero.title")}</h1><p>${T("results.count", { n: items.length })} · ${esc(H.cityName())}</p></div><div class="mz-plist">${H.stateOr(items, () => items.map(r => card(H, r, r.id === s.selected)).join(""))}</div></div>
   <div class="mk-feed mz-feed" data-keepscroll>${H.stateOr(items, () => items.map((r, i) => slide(H, r, i)).join(""))}</div>
  </div>`;
}
function detail(H, r) {
  const { T, esc, state } = H, v = H.verStatus(r), g = H.gallery(r), c = col(H, r);
  const stat = (k, val) => `<div><span>${T(k)}</span><b>${val}</b></div>`;
  return `<div class="mk-detail mz-detail c-${c} ${state.enter ? "enter" : ""}" data-keepscroll role="region" aria-label="${esc(r.name)}">
   <div class="mk-dtop"><button class="mk-round" data-act="back" aria-label="${esc(T("back"))}">${H.icon("left", 22)}</button>${H.favBtn(r, "mk-round")}</div>
   <div class="mk-dhead"><div class="mk-darch">${g.html}</div><div class="mk-dtxt"><p class="mk-k">${T("type." + r.type)}</p><h1>${esc(r.name)}</h1></div></div>
   <div class="mk-paper"><div class="mz-stats">${stat("stat.status", `<span class="${v.cls}">${T(r.ver?.state === "verified" ? "ver.verified" : r.ver?.state ? "ver." + r.ver.state : "ver.unverified")}</span>`)}${stat("stat.level", `L${r.level} ${H.ticks(r.level)}`)}${stat("stat.dist", `${r.dist.toFixed(1)} km`)}</div>
    <div class="mk-pcols">
     <section class="mk-block"><h2>${T("detail.verif")}</h2><div class="mk-ver ${v.cls}">${v.ic}<div><b>${v.title}</b><p>${v.sub}</p></div></div></section>
     <section class="mk-block"><h2>${T("detail.safety")}</h2>${H.factsHTML(r)}</section>
     <section class="mk-block"><h2>${T("detail.evidence")}</h2>${H.evidenceHTML(r)}</section>
     <section class="mk-block"><h2>${T("detail.reviews")}</h2>${H.reviewsHTML()}</section>
     <section class="mk-block"><h2>${T("detail.contact")}</h2>${H.contactHTML(r)}</section></div>${H.legal()}</div>${H.barHTML(r)}</div>`;
}
function after(H) {
  const rail = document.getElementById("rail"); if (!rail) return;
  const s = H.state, cards = [...rail.children], idx = Math.max(0, cards.findIndex(c => c.dataset.id === s.selected));
  rail.scrollTo({ left: cards[idx] ? cards[idx].offsetLeft - rail.offsetLeft - (rail.clientWidth - cards[idx].offsetWidth) / 2 : 0 });
  let t; rail.addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(() => {
    const mid = rail.scrollLeft + rail.clientWidth / 2; let best = cards[0], bd = 1e9;
    for (const c of cards) { const d = Math.abs(c.offsetLeft - rail.offsetLeft + c.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = c; } }
    if (best && best.dataset.id !== s.selected) { s.selected = best.dataset.id; cards.forEach(c => c.classList.toggle("on", c === best)); document.querySelectorAll(".pin").forEach(p => { const on = p.dataset.id === s.selected; p.dataset.sel = on; p.setAttribute("aria-pressed", on); p.firstElementChild.classList.toggle("sel", on); }); }
  }, 90); }, { passive: true });
}
start({ id: "mezcla", name: "Mezcla", wordmark: "GluHere", stroke: 1.9, view: "map", navIcon: 22, card: (H, r) => card(H, r, false), explore, detail, after });
