import { useEffect, useRef, useState } from "react";
import { GOOGLE_PLACES_KEY } from "./config";
import { LEVEL_COLOR, type Restaurant } from "./types";
import type { Candidate } from "./google";
import { t } from "./i18n";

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
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_PLACES_KEY)}&v=weekly&loading=async&callback=__gmReady`;
    s.async = true;
    s.onerror = () => reject(new Error("No se pudo cargar Google Maps"));
    document.head.appendChild(s);
  });
  return loading;
}

function popup(lines: (string | { href: string; text: string })[]): HTMLElement {
  const div = document.createElement("div");
  lines.forEach((l, i) => {
    if (i) div.appendChild(document.createElement("br"));
    if (typeof l === "string") div.appendChild(document.createTextNode(l));
    else { const a = document.createElement("a"); a.href = l.href; a.target = "_blank"; a.rel = "noreferrer"; a.textContent = l.text; div.appendChild(a); }
  });
  (div.firstChild as HTMLElement | null)?.nodeType === 3 && (div.style.fontSize = "13px");
  return div;
}

interface Props {
  items: Restaurant[];
  cands: Candidate[];
  selId?: string;
  onSelect: (id: string) => void;
  ctl: React.MutableRefObject<MapCtl | null>;
  onFail: () => void;
}

export default function GMap({ items, cands, selId, onSelect, ctl, onFail }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const info = useRef<google.maps.InfoWindow | null>(null);
  const markers = useRef<google.maps.Marker[]>([]);
  const [ready, setReady] = useState(false);
  const failRef = useRef(onFail);
  failRef.current = onFail;
  const itemsRef = useRef(items);
  itemsRef.current = items;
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
      const m = new Map(el.current, { center: { lat: 41.3874, lng: 2.1686 }, zoom: 13, streetViewControl: false, mapTypeControl: false, fullscreenControl: false });
      map.current = m;
      info.current = new google.maps.InfoWindow();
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
    const add = (lat: number, lng: number, color: string, scale: number, dashed: boolean, content: HTMLElement, click?: () => void) => {
      const mk = new google.maps.Marker({
        map: m, position: { lat, lng },
        icon: { path: google.maps.SymbolPath.CIRCLE, scale, fillColor: color, fillOpacity: 1, strokeColor: dashed ? "#333" : "#fff", strokeWeight: dashed ? 2 : 2 },
      });
      mk.addListener("click", () => { click?.(); info.current?.setContent(content); info.current?.open({ map: m, anchor: mk }); });
      markers.current.push(mk);
    };
    for (const r of items) {
      add(r.lat, r.lng, LEVEL_COLOR[r.level], r.id === selId ? 11 : 8, false,
        popup([r.name, t(`level.${r.level}.desc` as never), r.address || t("noAddress")]), () => selectRef.current(r.id));
    }
    for (const c of cands) {
      add(c.lat, c.lng, c.hundred ? "#2e7d32" : "#757575", 8, true,
        popup([c.name, t("g.candTitle"), c.address, ...(c.mapsUri ? [{ href: c.mapsUri, text: t("g.open") + " ↗" }] : [])]));
    }
  }, [items, cands, selId, ready]);

  useEffect(() => {
    const r = itemsRef.current.find(x => x.id === selId);
    if (r && map.current) { map.current.panTo({ lat: r.lat, lng: r.lng }); if ((map.current.getZoom() ?? 0) < 15) map.current.setZoom(16); }
  }, [selId, ready]); // solo al elegir un sitio, no cada vez que cambia la lista

  return <div ref={el} style={{ height: "100%", width: "100%" }} />;
}

function approx(a: google.maps.LatLng, b: google.maps.LatLng): number {
  const R = 6371000, rad = Math.PI / 180;
  const h = Math.sin(((b.lat() - a.lat()) * rad) / 2) ** 2 + Math.cos(a.lat() * rad) * Math.cos(b.lat() * rad) * Math.sin(((b.lng() - a.lng()) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
