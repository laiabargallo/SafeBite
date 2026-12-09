import { useEffect, useRef, useState } from "react";
import { GOOGLE_MAPS_KEY } from "./config";
import { LEVEL_COLOR, type Restaurant } from "./types";
import { resolvePhoto, type Candidate } from "./google";
import { classifyCandidate, GLUTEN_RE, trustOf } from "./classification";
import { trustText } from "./labels";
import { currentLang, t } from "./i18n";

export interface MapCtl {
  getCenter(): { lat: number; lng: number };
  getRadiusM(): number;
  setView(lat: number, lng: number, zoom: number): void;
  setZoom(zoom: number): void;
}

let loading: Promise<void> | undefined;
/** Carga la API JavaScript de Google Maps una sola vez. Rechaza si la clave/API no está bien configurada. */
export function loadGoogleMaps(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const w = window as unknown as Record<string, unknown>;
    w.gm_authFailure = () => { window.dispatchEvent(new Event("gm-auth-fail")); reject(new Error("Google Maps auth failure")); };
    w.__gmReady = () => resolve();
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_KEY)}&v=weekly&loading=async&callback=__gmReady`;
    s.async = true;
    s.onerror = () => reject(new Error("No se pudo cargar Google Maps"));
    document.head.appendChild(s);
  });
  return loading;
}

function popup(lines: (string | { href: string; text: string })[], photo?: { name: string; author?: string }): HTMLElement {
  const div = document.createElement("div");
  if (photo) {
    const img = document.createElement("img");
    void resolvePhoto(photo.name, 400).then(u => { if (u) img.src = u; else img.remove(); }); img.alt = ""; img.style.cssText = "width:220px;max-height:140px;object-fit:cover;border-radius:6px;display:block;margin-bottom:4px";
    div.appendChild(img);
    if (photo.author) { const f = document.createElement("small"); f.textContent = "📷 " + photo.author; f.style.cssText = "display:block;color:#666;margin-bottom:4px"; div.appendChild(f); }
  }
  lines.forEach((l, i) => {
    if (i) div.appendChild(document.createElement("br"));
    if (typeof l === "string") div.appendChild(document.createTextNode(l));
    else { const a = document.createElement("a"); a.href = l.href; a.target = "_blank"; a.rel = "noreferrer"; a.textContent = l.text; div.appendChild(a); }
  });
  (div.firstChild as HTMLElement | null)?.nodeType === 3 && (div.style.fontSize = "13px");
  return div;
}

/** Chincheta propia (SVG): maciza = sitio de SafeBite/OpenStreetMap con su color de nivel; hueca = descubierto en reseñas de Google. */
type PinStyle = "solid" | "verified" | "hollow";
function pin(color: string, opts: { style: PinStyle; selected: boolean }): google.maps.Icon {
  const k = opts.selected ? 1.3 : 1;
  const w = Math.round(30 * k), h = Math.round(40 * k);
  const body = "M15 1.5C7.9 1.5 2.2 7.2 2.2 14.3c0 9.4 12.8 24.2 12.8 24.2s12.8-14.8 12.8-24.2C27.8 7.2 22.1 1.5 15 1.5z";
  const wrap = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 30 40">${inner}</svg>`;
  // hueco = encontrado con Google (sin clasificar) · macizo = dato declarado (OSM, comunidad) · macizo con marca de verificación = SOLO verificado por SafeBite
  const svg = opts.style === "hollow"
    ? wrap(`<path d="${body}" fill="#fff" stroke="${color}" stroke-width="3" stroke-dasharray="4 2.5"/><circle cx="15" cy="14.3" r="4.6" fill="${color}"/>`)
    : wrap(`<path d="${body}" fill="${color}" stroke="${opts.selected ? "#2b2118" : "#fff"}" stroke-width="2.2"/>` +
        (opts.style === "verified"
          ? `<circle cx="15" cy="14.3" r="7" fill="#2b2118"/><path d="M11.4 14.4l2.6 2.6 4.8-5.2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
          : `<circle cx="15" cy="14.3" r="5" fill="#fff"/>`));
  return { url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg), scaledSize: new google.maps.Size(w, h), anchor: new google.maps.Point(w / 2, h - 1) };
}

function el_(tag: string, cls?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** Texto con las palabras de gluten resaltadas (sin innerHTML: el texto de Google nunca se interpreta como HTML). */
function highlighted(text: string, max = 170): HTMLElement {
  const short = text.length > max ? text.slice(0, max).replace(/\s+\S*$/, "") + "…" : text;
  const p = el_("p", "gp-quote");
  short.split(new RegExp(GLUTEN_RE.source, "gi")).forEach((part, i) => {
    if (i % 2 === 1) p.appendChild(el_("mark", undefined, part));
    else p.appendChild(document.createTextNode(part));
  });
  return p;
}

/** Ficha de un sitio descubierto en reseñas: foto, datos y POR QUÉ aparece (las reseñas que hablan de gluten). */
function candPopup(c: Candidate, onPropose: (c: Candidate) => void): HTMLElement {
  const root = el_("div", "gp");
  if (c.photo) {
    const img = document.createElement("img");
    void resolvePhoto(c.photo.name, 500).then(u => { if (u) img.src = u; else img.remove(); }); img.alt = ""; img.className = "gp-img";
    root.appendChild(img);
    if (c.photo.author) root.appendChild(el_("small", "gp-credit", "📷 " + c.photo.author));
  }
  root.appendChild(el_("h4", "gp-title", c.name));
  const meta = [c.rating != null ? `★ ${c.rating}${c.ratingCount != null ? ` (${c.ratingCount})` : ""}` : "", c.address].filter(Boolean).join(" · ");
  if (meta) root.appendChild(el_("div", "gp-meta", meta));
  const k = classifyCandidate(c);
  const badges = el_("div", "gp-badges");
  badges.appendChild(el_("span", "pill-lite", t("level.0.label")));
  badges.appendChild(el_("span", "trust " + k.trust, trustText(k.trust, ["google"], undefined, currentLang())));
  if (k.caution) badges.appendChild(el_("span", "gsig warn", t("g.cautionTag")));
  root.appendChild(badges);
  root.appendChild(el_("div", "gp-count", c.analyzed > 0 ? t("g.mentionsOf", { n: c.mentions, m: c.analyzed }) : t("g.returnedOnly")));
  if (c.reviews.length) root.appendChild(el_("div", "gp-note", t("g.testimony")));
  c.reviews.slice(0, 2).forEach(v => {
    const q = highlighted(v.text);
    if (v.caution) { q.classList.add("caution"); q.prepend(el_("b", "cautiontag", t("g.cautionReview") + " · ")); }
    root.appendChild(q);
  });
  root.appendChild(el_("div", "gp-notice", t("notice.confirm")));
  root.appendChild(el_("div", "gp-note", t("g.candNote")));
  const btn = el_("button", "gp-btn", t("g.propose")) as HTMLButtonElement;
  btn.type = "button";
  btn.onclick = () => onPropose(c);
  root.appendChild(btn);
  if (c.mapsUri) {
    const a = el_("a", "gp-link", t("g.open") + " ↗") as HTMLAnchorElement;
    a.href = c.mapsUri; a.target = "_blank"; a.rel = "noreferrer";
    root.appendChild(a);
  }
  return root;
}

interface Props {
  items: Restaurant[];
  cands: Candidate[];
  selId?: string;
  onSelect: (id: string) => void;
  onPropose: (c: Candidate) => void;
  onPoi: (placeId: string) => void;
  ctl: React.MutableRefObject<MapCtl | null>;
  onFail: () => void;
}

export default function GMap({ items, cands, selId, onSelect, onPropose, onPoi, ctl, onFail }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const info = useRef<google.maps.InfoWindow | null>(null);
  const markers = useRef<google.maps.Marker[]>([]);
  const reg = useRef<Record<string, { mk: google.maps.Marker; content: HTMLElement; lat: number; lng: number }>>({});
  const [ready, setReady] = useState(false);
  const failRef = useRef(onFail);
  failRef.current = onFail;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const proposeRef = useRef(onPropose);
  proposeRef.current = onPropose;
  const poiRef = useRef(onPoi);
  poiRef.current = onPoi;
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  useEffect(() => {
    let dead = false;
    const fail = () => { if (!dead) failRef.current(); };
    window.addEventListener("gm-auth-fail", fail); // la clave/API no permite Maps JavaScript: volvemos al mapa de OpenStreetMap
    loadGoogleMaps().then(async () => {
      const { Map } = (await google.maps.importLibrary("maps")) as google.maps.MapsLibrary;
      await google.maps.importLibrary("marker");
      if (dead || !el.current) return;
      const m = new Map(el.current, { center: { lat: 41.3874, lng: 2.1686 }, zoom: 13, streetViewControl: false, mapTypeControl: false, fullscreenControl: false, clickableIcons: true, gestureHandling: "greedy",
        // Mapa más limpio, con los negocios de Google en discreto
        styles: [
          { elementType: "geometry", stylers: [{ color: "#f7f1e6" }] },
          { elementType: "labels.text.fill", stylers: [{ color: "#8a7b6b" }] },
          { elementType: "labels.text.stroke", stylers: [{ color: "#fffaf1" }] },
          { featureType: "water", elementType: "geometry", stylers: [{ color: "#cfe3ec" }] },
          { featureType: "landscape.natural", elementType: "geometry", stylers: [{ color: "#f1ead9" }] },
          { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#e4ecd3" }] },
          { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
          { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#efe4d2" }] },
          { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#ffe7b3" }] },
          { featureType: "poi.business", elementType: "labels.text.fill", stylers: [{ color: "#9a6b3c" }] },
          { featureType: "poi.attraction", stylers: [{ visibility: "off" }] },
          { featureType: "transit", stylers: [{ visibility: "off" }] },
          { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
        ] });
      map.current = m;
      info.current = new google.maps.InfoWindow({ maxWidth: 300 });
      ctl.current = {
        getCenter: () => { const c = m.getCenter(); return { lat: c?.lat() ?? 41.3874, lng: c?.lng() ?? 2.1686 }; },
        getRadiusM: () => {
          const b = m.getBounds(), c = m.getCenter();
          if (!b || !c) return 15000;
          return Math.min(Math.max(google.maps.geometry?.spherical ? google.maps.geometry.spherical.computeDistanceBetween(c, b.getNorthEast()) : approx(c, b.getNorthEast()), 5000), 50000);
        },
        setView: (lat, lng, z) => { m.setCenter({ lat, lng }); m.setZoom(z); },
        setZoom: z => m.setZoom(z),
      };
      // Clic en un negocio del mapa de Google: se abre su ficha para poder proponerlo
      m.addListener("click", (ev: google.maps.MapMouseEvent | google.maps.IconMouseEvent) => {
        const pid = (ev as google.maps.IconMouseEvent).placeId;
        if (pid) { ev.stop(); poiRef.current(pid); }
      });
      setReady(true);
    }).catch(() => fail());
    return () => { dead = true; window.removeEventListener("gm-auth-fail", fail); };
  }, [ctl]); // se crea UNA sola vez: recrearlo reiniciaba el mapa y borraba las chinchetas

  // Chinchetas: restaurantes (por nivel) y descubiertos en reseñas de Google (discontinuo)
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    markers.current.forEach(x => x.setMap(null));
    markers.current = [];
    reg.current = {};
    // Punto macizo = sitio de SafeBite/OpenStreetMap. Anillo hueco = descubierto en reseñas de Google (sin comprobar).
    const add = (key: string, lat: number, lng: number, color: string, _scale: number, style: PinStyle, content: HTMLElement, click?: () => void) => {
      const sel = key === selId;
      const mk = new google.maps.Marker({
        map: m, position: { lat, lng }, zIndex: sel ? 999 : undefined,
        icon: pin(color, { style, selected: sel }),
      });
      mk.addListener("click", () => { click?.(); info.current?.setContent(content); info.current?.open({ map: m, anchor: mk }); });
      markers.current.push(mk);
      reg.current[key] = { mk, content, lat, lng };
    };
    for (const r of items) {
      add(r.id, r.lat, r.lng, LEVEL_COLOR[r.level], r.id === selId ? 12 : 8, trustOf(r) === "verified" ? "verified" : "solid",
        popup([r.name, t(`level.${r.level}.label` as never), trustText(trustOf(r), r.sources, r.verification, currentLang()), r.address || t("noAddress"), t("notice.confirm")]), () => selectRef.current(r.id));
    }
    for (const c of cands) {
      add(c.gid, c.lat, c.lng, c.mentions > 0 ? "#e8751a" : "#a89888", c.gid === selId ? 12 : 8, "hollow",
        candPopup(c, x => proposeRef.current(x)),
        () => selectRef.current(c.gid));
    }
  }, [items, cands, selId, ready]);

  useEffect(() => {
    const r = selId ? reg.current[selId] : undefined;
    const m = map.current;
    if (r && m) {
      m.panTo({ lat: r.lat, lng: r.lng });
      if ((m.getZoom() ?? 0) < 16) m.setZoom(16);
      info.current?.setContent(r.content); // abre la ficha sobre la chincheta, con foto si hay
      info.current?.open({ map: m, anchor: r.mk });
    }
  }, [selId, ready]); // solo al elegir un sitio, no cada vez que cambia la lista

  return <div ref={el} style={{ height: "100%", width: "100%" }} />;
}

function approx(a: google.maps.LatLng, b: google.maps.LatLng): number {
  const R = 6371000, rad = Math.PI / 180;
  const h = Math.sin(((b.lat() - a.lat()) * rad) / 2) ** 2 + Math.cos(a.lat() * rad) * Math.cos(b.lat() * rad) * Math.sin(((b.lng() - a.lng()) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
