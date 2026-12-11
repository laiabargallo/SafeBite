// Concepto B · RUTA — exploración inmersiva centrada en el mapa, modo oscuro nocturno, tipografía ancha.
import { start } from "../shared/engine.js";
const ticksTxt = r => `L${r.level}`;
const rcard = (H, r, sel) => `<article class="rt-card ${sel ? "on" : ""}" data-id="${r.id}"><button class="rt-open" data-act="open" data-id="${r.id}" aria-label="${H.esc(r.name)}">${H.photo(r, 1)}</button>${H.favBtn(r, "rt-fav")}<div class="rt-info"><p class="rt-k">${H.T("type." + r.type)} · ${H.distTxt(r)}</p><h3><button data-act="open" data-id="${r.id}">${H.esc(r.name)}</button></h3>${H.safeLine(r, 16)}</div></article>`;
const pin = (r, sel) => `<span class="rt-pin ${sel ? "sel" : ""} ${r.ver?.state === "verified" ? "v" : ""}">${r.dist.toFixed(1)}<small>km</small></span>`;
function explore(H) {
  const { state: s, T, esc } = H, items = H.visible(), list = s.view === "list";
  if (items.length && !items.some(r => r.id === s.selected)) s.selected = items[0].id;
  const m = H.mode();
  return `<div class="rt" data-view="${s.view}">
   ${H.mapHTML(items, pin)}
   <div class="rt-top">${H.searchForm("rt-search")}${H.chipsRow("rt-chips")}</div>
   <div class="rt-panel" data-keepscroll>
     <div class="rt-phead"><h1>${T("hero.title")}</h1><p>${T("results.count", { n: items.length })} · ${esc(H.cityName())}</p></div>
     <div class="rt-vlist">${H.stateOr(items, () => items.map(r => rcard(H, r, r.id === s.selected)).join(""))}</div>
   </div>
   <div class="rt-railwrap">${m === "normal" ? `<div class="rt-rail" id="rail" tabindex="0" role="group" aria-label="${esc(T("results.count", { n: items.length }))}">${items.map(r => rcard(H, r, r.id === s.selected)).join("")}</div>` : `<div class="rt-railstate">${H.stateOr(items, () => "")}</div>`}</div>
   <button class="rt-toggle" data-act="view" data-v="${list ? "map" : "list"}">${H.icon(list ? "map" : "list", 18)}${T(list ? "view.mapbtn" : "view.listbtn")}</button>
  </div>`;
}
function detail(H, r) {
  const { T, esc, state } = H, v = H.verStatus(r), g = H.gallery(r);
  const stat = (k, val) => `<div><span>${T(k)}</span><b>${val}</b></div>`;
  return `<div class="rt-detail ${state.enter ? "enter" : ""}" data-keepscroll role="region" aria-label="${esc(r.name)}">
   <div class="rt-hero"><div class="rt-gal">${g.html}</div><div class="rt-fade"></div>
     <div class="rt-dtop"><button class="rt-round" data-act="back" aria-label="${esc(T("back"))}">${H.icon("left", 22)}</button>${H.favBtn(r, "rt-round")}</div></div>
   <div class="rt-dbody"><p class="rt-k">${T("type." + r.type)}</p><h1>${esc(r.name)}</h1>
    <div class="rt-stats">${stat("stat.status", `<span class="${v.cls}">${H.T(r.ver?.state === "verified" ? "ver.verified" : r.ver?.state ? "ver." + r.ver.state : "ver.unverified")}</span>`)}${stat("stat.level", `L${r.level} ${H.ticks(r.level)}`)}${stat("stat.dist", `${r.dist.toFixed(1)} km`)}</div>
    <section class="rt-sec"><h2>${H.icon("shield", 18)}${T("detail.verif")}</h2><div class="rt-ver ${v.cls}">${v.ic}<div><b>${v.title}</b><p>${v.sub}</p></div></div></section>
    <section class="rt-sec"><h2>${H.icon("utensils", 18)}${T("detail.safety")}</h2>${H.factsHTML(r)}</section>
    <section class="rt-sec"><h2>${H.icon("doc", 18)}${T("detail.evidence")}</h2>${H.evidenceHTML(r)}</section>
    <section class="rt-sec"><h2>${H.icon("globe", 18)}${T("detail.reviews")}</h2>${H.reviewsHTML()}</section>
    <section class="rt-sec"><h2>${H.icon("pin", 18)}${T("detail.contact")}</h2>${H.contactHTML(r)}</section>
    ${H.legal()}</div>${H.barHTML(r)}</div>`;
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
start({ id: "ruta", name: "Ruta", wordmark: "GluHere", stroke: 1.8, view: "map", card: (H, r) => rcard(H, r, false), explore, detail, after });
