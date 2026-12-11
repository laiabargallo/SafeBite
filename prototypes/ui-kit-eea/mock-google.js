// MODO SIMULADO: sustituye a Google para probar el CABLEADO de la página sin red ni claves.
// NO reproduce el renderizado, el ranking, el recuento ni la facturación reales de Google. Las reseñas, nombres y cifras son SINTÉTICOS.
// Se carga solo con ?mock=1 y la página muestra una marca «SIMULADO».
const net = path => window.__sbDiag?.recordNet(`https://mock.invalid/${path}`);
const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const CITY_C = { tarragona: [41.1189, 1.2445], reus: [41.1561, 1.1069], barcelona: [41.3874, 2.1686] };
const REV = [
  "[RESEÑA SINTÉTICA] Muy rico, pedimos sin gluten y sin problema.",
  "[RESEÑA SINTÉTICA] Soy celiaco y me atendieron genial; cuidan la contaminación cruzada.",
  "[RESEÑA SINTÉTICA] Buen servicio, nada especial.",
  "[RESEÑA SINTÉTICA] Tenen opcions sense gluten i són molt amables.",
  "[RESEÑA SINTÉTICA] Gluten free pasta available, celiac friendly.",
  "[RESEÑA SINTÉTICA] Terraza agradable y precios correctos.",
];
function fixtures() {
  const out = [];
  for (const [c, [la, lo]] of Object.entries(CITY_C)) for (let i = 0; i < 20; i++) {
    const rev = [REV[i % 6], REV[(i * 2 + 1) % 6], REV[(i + 3) % 6]].slice(0, 1 + (i % 3));
    out.push({ id: `MOCK_${c}_${i}`, city: c, name: `Restaurante Ficticio ${i + 1} (${c})`, location: { lat: la + ((i % 5) - 2) * 0.004, lng: lo + (Math.floor(i / 5) - 2) * 0.005 }, reviews: rev, rating: 3.5 + (i % 15) / 10 });
  }
  return out;
}
const FX = fixtures();
const byId = id => FX.find(f => f.id === id);
const count = (f, q) => (q ? f.reviews.filter(r => norm(r).includes(norm(q))).length : f.reviews.length);

const gmapsListeners = {};
class FakeInnerMap {
  constructor(host) { this.host = host; this.c = { lat: 41.1189, lng: 1.2445 }; this.z = 14; }
  setOptions() {}
  getCenter() { return { lat: () => this.c.lat, lng: () => this.c.lng }; }
  setCenter(p) { this.c = { lat: typeof p.lat === "function" ? p.lat() : p.lat, lng: typeof p.lng === "function" ? p.lng() : p.lng }; this.host._paint(); this._idle(); }
  setZoom(z) { this.z = z; this._idle(); }
  getBounds() { const d = 0.03 * Math.pow(2, 14 - this.z); const c = this.c; return { getNorthEast: () => ({ lat: () => c.lat + d, lng: () => c.lng + d * 1.4 }), getSouthWest: () => ({ lat: () => c.lat - d, lng: () => c.lng - d * 1.4 }) }; }
  fitBounds(b) { if (b._n) { this.c = { lat: (b._n + b._s) / 2, lng: (b._e + b._w) / 2 }; } this.host._paint(); this._idle(); }
  addListener(ev, fn) { (gmapsListeners[ev] ||= []).push(fn); }
  _idle() { setTimeout(() => (gmapsListeners.idle || []).forEach(f => f()), 30); }
}
class GmpMap extends HTMLElement {
  connectedCallback() {
    if (this.innerMap) return;
    this.style.cssText = "display:block;position:relative;overflow:hidden;background:repeating-linear-gradient(0deg,#e4eadf 0 39px,#d7dfd0 39px 40px),repeating-linear-gradient(90deg,transparent 0 39px,#d7dfd0 39px 40px);";
    this.innerMap = new FakeInnerMap(this); this._markers = new Set();
    const c = (this.getAttribute("center") || "41.1189,1.2445").split(",").map(Number); this.innerMap.c = { lat: c[0], lng: c[1] };
    this.innerMap.z = Number(this.getAttribute("zoom") || 14);
    net("tiles/vt/mock"); this._paint();
  }
  _paint() { for (const m of this._markers) m._place(); }
  _xy(p) { const s = 9000 * Math.pow(2, this.innerMap.z - 14); const r = this.getBoundingClientRect(); return [r.width / 2 + (p.lng - this.innerMap.c.lng) * s, r.height / 2 - (p.lat - this.innerMap.c.lat) * s * 1.3]; }
}
class Marker extends HTMLElement {
  constructor(o = {}) { super(); this._o = o; this.content = o.content; this.style.cssText = "position:absolute;cursor:pointer;z-index:5"; if (o.content) this.append(o.content); this._map = null; this._pos = o.position; if (o.title) this.title = o.title; this.map = o.map; }
  get map() { return this._map; } set map(m) { if (this._map) this._map.host._markers.delete(this); this._map = m; this.remove(); if (m) { m.host.append(this); m.host._markers.add(this); this._place(); } }
  _place() { if (!this._map || !this._pos) return; const [x, y] = this._map.host._xy(this._pos); this.style.left = `${x - 14}px`; this.style.top = `${y - 28}px`; }
  connectedCallback() { this.addEventListener("click", () => this.dispatchEvent(new Event("gmp-click"))); }
}
class LatLngBounds { constructor() { this._n = -90; this._s = 90; this._e = -180; this._w = 180; } extend(p) { this._n = Math.max(this._n, p.lat); this._s = Math.min(this._s, p.lat); this._e = Math.max(this._e, p.lng); this._w = Math.min(this._w, p.lng); } }

// ---- elementos de contenido -----------------------------------------------------------------------------------------
class Passive extends HTMLElement {}
class Reviews extends HTMLElement {
  static observedAttributes = ["query"];
  get searchReviewsCount() { const f = this._fx(); return f ? count(f, this.getAttribute("query")) : undefined; }
  _fx() { const d = this.closest("gmp-advanced-place-details"); const p = d?.querySelector("gmp-place-details-place-request")?.place; return p ? byId(p.id) : null; }
  attributeChangedCallback() { if (this.isConnected) setTimeout(() => this.dispatchEvent(new Event("gmp-load")), 60); }
  connectedCallback() { setTimeout(() => this.dispatchEvent(new Event("gmp-load")), 120); }
}
class Media extends HTMLElement {
  get searchMediaCount() { const d = this.closest("gmp-advanced-place-details"); const p = d?.querySelector("gmp-place-details-place-request")?.place; const f = p && byId(p.id); return f ? count(f, this.getAttribute("query")) : undefined; }
}
class Details extends HTMLElement {
  connectedCallback() { this._r = this.querySelector("gmp-place-details-place-request"); this._shadow ||= this.attachShadow({ mode: "open" }); this._obs = setInterval(() => this._render(), 150); }
  disconnectedCallback() { clearInterval(this._obs); }
  _render() {
    const p = this._r?.place; if (!p || p.id === this._last) return; this._last = p.id; const f = byId(p.id); if (!f) return;
    const q = this.querySelector("gmp-place-reviews")?.getAttribute("query");
    const hits = f.reviews.filter(r => !q || norm(r).includes(norm(q)));
    this._shadow.innerHTML = `<div style="font:14px system-ui;padding:10px;border:1px solid var(--gmp-mat-color-outline-decorative,#ddd);border-radius:var(--gmp-card-border-radius,12px);background:var(--gmp-mat-color-surface,#fff)"><b>${f.name}</b><div>★ ${f.rating.toFixed(1)} (simulado)</div><div style="height:70px;background:#ccc;margin:6px 0;display:grid;place-items:center;font-size:12px">foto simulada</div>${hits.map(h => `<p style="margin:4px 0;font-size:13px">${h}</p>`).join("") || "<p>Sin reseñas que coincidan.</p>"}<small>Atribución simulada · no es Google</small></div>`;
    net("places-ui/details"); net("photo/x");
  }
}
const requestPlaces = new WeakMap();
class DetailsRequest extends HTMLElement { get place() { return requestPlaces.get(this); } set place(p) { requestPlaces.set(this, p); } }
class TextReq extends HTMLElement {}
class Search extends HTMLElement {
  connectedCallback() {
    this._shadow ||= this.attachShadow({ mode: "open" }); this._mo?.disconnect();
    this._mo = new MutationObserver(() => this._run()); this._mo.observe(this, { subtree: true, attributes: true, childList: true });
    setTimeout(() => this._run(), 50);
  }
  _run() {
    clearTimeout(this._t);
    this._t = setTimeout(() => {
      const r = this.querySelector("gmp-place-text-search-request"); if (!r) return;
      const q = r.getAttribute("text-query"), n = Number(r.getAttribute("max-result-count") || 20);
      const key = `${q}|${n}|${r.getAttribute("location-restriction") || r.getAttribute("location-bias")}`; if (key === this._key) return; this._key = key;
      const lb = (r.getAttribute("location-bias") || "").split(",").map(Number);
      const lr = r.getAttribute("location-restriction");
      let center = lb.length === 2 && lb.every(Number.isFinite) ? lb : null;
      if (lr) { const [a, b] = lr.split("|").map(s => s.split(",").map(Number)); center = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
      const near = FX.filter(f => !center || (Math.abs(f.location.lat - center[0]) < 0.08 && Math.abs(f.location.lng - center[1]) < 0.12));
      const extra = norm(q).replace("restaurantes", "").trim();
      const pool = extra ? near.filter(f => f.reviews.some(rv => norm(rv).includes(extra))) : near;
      const tpl = this.querySelector("template[slot='details-item']"); const term = tpl?.content.querySelector("gmp-place-reviews")?.getAttribute("query");
      this.places = pool.slice(0, n).map(f => ({ id: f.id, location: f.location, displayName: f.name }));
      this._shadow.innerHTML = this.places.map((p, i) => { const f = byId(p.id); const hits = term ? count(f, term) : f.reviews.length; return `<div data-i="${i}" style="font:13px system-ui;border:1px solid var(--gmp-mat-color-outline-decorative,#ddd);border-radius:var(--gmp-card-border-radius,12px);padding:8px;margin:5px 0;background:var(--gmp-mat-color-surface,#fff);cursor:pointer"><b>${i + 1}. ${f.name}</b> ★ ${f.rating.toFixed(1)}<div style="font-size:12px;color:#666">${term ? `reseñas filtradas por «${term}»: ${hits} (sintético)` : "sin filtro"}</div></div>`; }).join("");
      this._shadow.onclick = e => { const d = e.target.closest("[data-i]"); if (d) { const e2 = new Event("gmp-select"); e2.place = this.places[Number(d.dataset.i)]; this.dispatchEvent(e2); } };
      net("places-ui/search"); for (let i = 0; i < this.places.length; i++) net("photo/x" + i);
      this.dispatchEvent(new Event("gmp-load"));
    }, 80);
  }
}
class List extends Search {
  _run() {
    const ids = (this.getAttribute("places") || "").split(" ").filter(Boolean).map(s => s.replace("places/", ""));
    this._shadow ||= this.attachShadow({ mode: "open" });
    this.places = ids.map(id => byId(id)).filter(Boolean).map(f => ({ id: f.id, location: f.location }));
    this._shadow.innerHTML = this.places.map((p, i) => `<div data-i="${i}" style="font:13px system-ui;border:1px solid #ddd;border-radius:12px;padding:8px;margin:5px 0;cursor:pointer"><b>${byId(p.id).name}</b></div>`).join("");
    this._shadow.onclick = e => { const d = e.target.closest("[data-i]"); if (d) { const e2 = new Event("gmp-select"); e2.place = this.places[Number(d.dataset.i)]; this.dispatchEvent(e2); } };
    net("places-ui/list"); setTimeout(() => this.dispatchEvent(new Event("gmp-load")), 40);
  }
}
class Auto extends HTMLElement { connectedCallback() { this.innerHTML = '<input placeholder="Ciudad (simulado)" style="width:100%;padding:6px" />'; this.querySelector("input").onkeydown = e => { if (e.key !== "Enter") return; const e2 = new Event("gmp-select"); const c = CITY_C[norm(e.target.value)] || CITY_C.reus; e2.place = { id: "MOCK_city", location: { lat: c[0], lng: c[1] } }; net("places-ui/autocomplete"); this.dispatchEvent(e2); }; } }

const defs = { "gmp-map": GmpMap, "gmp-advanced-place-details": Details, "gmp-place-details-place-request": DetailsRequest, "gmp-place-text-search-request": TextReq,
  "gmp-advanced-place-search": Search, "gmp-advanced-place-list": List, "gmp-place-reviews": Reviews, "gmp-place-media": Media, "gmp-basic-place-autocomplete": Auto };
for (const t of ["name", "rating", "address", "open-now-status", "review-summary", "attribution"]) defs[`gmp-place-${t}`] = class extends Passive {};
for (const [k, v] of Object.entries(defs)) if (!customElements.get(k)) customElements.define(k, v);
window.google = { maps: { importLibrary: async name => ({ maps: {}, places: {}, marker: { AdvancedMarkerElement: Marker } })[name], LatLngBounds } };
customElements.define("gmp-mock-marker", Marker);
// AdvancedMarkerElement real es un custom element; aquí lo creamos con el nombre propio anterior.
