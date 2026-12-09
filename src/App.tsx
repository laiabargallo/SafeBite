import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from "react-leaflet";
import type { Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { searchGlutenFree } from "./osm";
import { LEVEL_INFO, SOURCE_LABEL, type Restaurant, type SafetyLevel } from "./types";

function FlyTo({ r }: { r?: Restaurant }) {
  const map = useMap();
  if (r) map.flyTo([r.lat, r.lng], 16, { duration: 0.6 });
  return null;
}

function GrabMap({ mapRef }: { mapRef: React.MutableRefObject<LeafletMap | null> }) {
  const map = useMap();
  mapRef.current = map;
  useEffect(() => {
    // Leaflet no se entera solo de cambios de tamaño del contenedor: recalcula.
    const el = map.getContainer();
    const refresh = () => map.invalidateSize();
    const ro = new ResizeObserver(refresh);
    ro.observe(el);
    window.addEventListener("orientationchange", refresh);
    refresh();
    return () => {
      ro.disconnect();
      window.removeEventListener("orientationchange", refresh);
    };
  }, [map]);
  return null;
}

function Badge({ level }: { level: SafetyLevel }) {
  return <span className="badge" style={{ background: LEVEL_INFO[level].color }}>{LEVEL_INFO[level].label}</span>;
}

export default function App() {
  const [items, setItems] = useState<Restaurant[]>([]);
  const mapRef = useRef<LeafletMap | null>(null);
  const [status, setStatus] = useState<string>("Pulsa «Cerca de mí» para empezar.");
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [minLevel, setMinLevel] = useState<SafetyLevel>(3);
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [selId, setSelId] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [exportText, setExportText] = useState<string>();
  const [newVersion, setNewVersion] = useState(false);

  useEffect(() => {
    // ¿Hay una versión más nueva publicada? Se comprueba al abrir y al volver a la pestaña.
    const check = () =>
      fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" })
        .then(r => (r.ok ? r.json() : null))
        .then((v: { build?: string } | null) => { if (v?.build && v.build !== __BUILD__ && __BUILD__ !== "dev") setNewVersion(true); })
        .catch(() => {});
    check();
    const onVis = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    // Locales comprobados por SafeBite: se editan en public/locales.json
    fetch("./locales.json")
      .then(r => (r.ok ? r.json() : []))
      .then((list: Omit<Restaurant, "id" | "source" | "verified">[]) => {
        const curated: Restaurant[] = list.map((x, i) => ({ ...x, id: `cur-${i}`, source: "curated", verified: true }));
        setItems(prev => [...curated, ...prev.filter(r => !r.id.startsWith("cur-"))]);
      })
      .catch(() => {});
  }, []);

  const counts = useMemo(() => ({
    1: items.length,
    2: items.filter(r => r.level >= 2).length,
    3: items.filter(r => r.level >= 3).length,
  }), [items]);

  const filtered = useMemo(
    () => items.filter(r =>
      r.level >= minLevel &&
      (!onlyVerified || r.verified) &&
      (r.name + r.cuisine + r.city).toLowerCase().includes(query.toLowerCase())),
    [items, query, minLevel, onlyVerified],
  );
  const selected = items.find(r => r.id === selId);

  async function load(lat: number, lng: number, fly: boolean) {
    setLoading(true);
    try {
      if (fly) mapRef.current?.setView([lat, lng], 14);
      let found: Restaurant[] = [];
      let usedKm = 0;
      for (const km of [3, 10, 30]) {
        setStatus(`Buscando restaurantes sin gluten en ${km} km…`);
        found = await searchGlutenFree(lat, lng, km * 1000);
        usedKm = km;
        if (found.length > 0) break;
      }
      setItems(prev => {
        const mine = prev.filter(r => !r.id.startsWith("osm-"));
        const ids = new Set(mine.map(r => r.id));
        return [...mine, ...found.filter(r => !ids.has(r.id))];
      });
      if (found.length > 0) {
        setStatus(`${found.length} sitios en ${usedKm} km (datos de OpenStreetMap).`);
        if (usedKm > 3) mapRef.current?.setZoom(usedKm === 10 ? 12 : 10);
      } else {
        setStatus("OpenStreetMap no tiene ningún local sin gluten marcado en 30 km. Es falta de datos, no un error: puedes proponer uno con «+ Proponer».");
      }
    } catch (e) {
      setStatus("Error al consultar OpenStreetMap: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setLoading(false);
    }
  }

  async function copyList() {
    const rows = filtered.map(r => [
      r.name, r.address, r.city, LEVEL_INFO[r.level].label, SOURCE_LABEL[r.source],
      r.sourceUrl ?? "", `${r.lat.toFixed(5)},${r.lng.toFixed(5)}`,
    ].join("\t"));
    const header = ["Nombre", "Dirección", "Ciudad", "Nivel", "Fuente", "Enlace", "Coordenadas"].join("\t");
    const text = [header, ...rows].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setStatus(`Copiados ${rows.length} locales. Pégalos en una hoja de cálculo o en un mensaje.`);
    } catch {
      setExportText(text); // el navegador no deja copiar: se muestra para copiar a mano
    }
  }

  function nearMe() {
    if (!navigator.geolocation) return setStatus("Tu navegador no permite geolocalización.");
    setStatus("Obteniendo tu ubicación…");
    navigator.geolocation.getCurrentPosition(
      pos => load(pos.coords.latitude, pos.coords.longitude, true),
      () => setStatus("No pude obtener tu ubicación. Mueve el mapa y usa «Buscar en esta zona»."),
      { enableHighAccuracy: false, timeout: 10000 },
    );
  }

  function searchHere() {
    const c = mapRef.current?.getCenter();
    if (c) load(c.lat, c.lng, false);
  }

  function addRestaurant(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r: Restaurant = {
      id: crypto.randomUUID(),
      name: String(f.get("name")),
      city: String(f.get("city")),
      address: String(f.get("address")),
      lat: Number(f.get("lat")),
      lng: Number(f.get("lng")),
      cuisine: String(f.get("cuisine")),
      level: Number(f.get("level")) as SafetyLevel,
      verified: false, // las propuestas nuevas nunca nacen verificadas
      notes: String(f.get("notes")),
      source: "user",
      sourceUrl: String(f.get("sourceUrl") || "") || undefined,
    };
    setItems(prev => [r, ...prev]);
    setAdding(false);
    setSelId(r.id);
  }

  return (
    <>
      {newVersion && (
        <div className="update-banner">
          Hay una versión nueva de SafeBite.
          <button onClick={() => { const u = new URL(location.href); u.searchParams.set("v", String(Date.now())); location.replace(u.toString()); }}>Actualizar</button>
        </div>
      )}
      <header>
        <h1>🌾 SafeBite <small>Restaurantes sin gluten</small></h1>
        <button className="add-btn" onClick={() => setAdding(true)}>+ Proponer</button>
      </header>
      <div className="disclaimer">Información orientativa. Confirma siempre con el restaurante antes de comer.</div>
      <div className="filters">
        <button className="chip on" disabled={loading} onClick={nearMe}>📍 Cerca de mí</button>
        <button className="chip" disabled={loading} onClick={searchHere}>🔍 Buscar en esta zona</button>
        <input type="search" placeholder="Buscar nombre, cocina, ciudad…" value={query} onChange={e => setQuery(e.target.value)} />
        {([1, 2, 3] as SafetyLevel[]).map(l => (
          <button key={l} className={"chip" + (minLevel === l ? " on" : "")} onClick={() => setMinLevel(l)}>
            {(l === 1 ? "Todos" : l === 2 ? "Protocolo+" : "100% sin gluten") + ` (${counts[l]})`}
          </button>
        ))}
        <button className="chip" disabled={filtered.length === 0} onClick={copyList}>📋 Copiar lista ({filtered.length})</button>
        <button className={"chip" + (onlyVerified ? " on" : "")} onClick={() => setOnlyVerified(v => !v)}>✔ Verificados</button>
      </div>
      <div className="status">{status}<span className="build"> · v{__BUILD__}</span></div>
      <main>
        <section className="list">
          {filtered.length === 0 && items.length > 0 && <p className="muted">Sin resultados con estos filtros.</p>}
          {items.length === 0 && (
            <div className="empty">
              <p><b>Encuentra restaurantes sin gluten cerca de ti.</b></p>
              <p className="muted">Usa tu ubicación o mueve el mapa a otra ciudad y pulsa «Buscar en esta zona».</p>
              <button className="primary-btn" disabled={loading} onClick={nearMe}>📍 Cerca de mí</button>
            </div>
          )}
          {filtered.map(r => (
            <div key={r.id} className={"card" + (r.id === selId ? " sel" : "")} onClick={() => setSelId(r.id)}>
              <h3>{r.name} {r.verified && "✔"}</h3>
              <Badge level={r.level} />
              <span className="muted">{[r.cuisine, r.city].filter(Boolean).join(" · ")}</span>
              {r.notes && <p className="muted" style={{ margin: "6px 0 0" }}>{r.notes}</p>}
              <p className="muted" style={{ margin: "6px 0 0", fontSize: ".75rem" }}>
                Fuente: {SOURCE_LABEL[r.source]}
                {r.sourceUrl && <> · <a href={r.sourceUrl} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>ver prueba</a></>}
              </p>
            </div>
          ))}
        </section>
        <section className="map">
          <MapContainer center={[41.3874, 2.1686]} zoom={13} style={{ height: "100%" }}>
            <TileLayer attribution='&copy; OpenStreetMap' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <GrabMap mapRef={mapRef} />
            <FlyTo r={selected} />
            {filtered.map(r => (
              <CircleMarker key={r.id} center={[r.lat, r.lng]} radius={r.id === selId ? 12 : 9}
                pathOptions={{ color: "#fff", weight: 2, fillColor: LEVEL_INFO[r.level].color, fillOpacity: 1 }}
                eventHandlers={{ click: () => setSelId(r.id) }}>
                <Popup><b>{r.name}</b><br />{LEVEL_INFO[r.level].desc}<br />{r.address}<br /><small>{SOURCE_LABEL[r.source]}</small></Popup>
              </CircleMarker>
            ))}
          </MapContainer>
        </section>
      </main>

      {exportText && (
        <dialog open ref={el => { if (el && !el.open) el.showModal(); }} onClose={() => setExportText(undefined)}>
          <form onSubmit={e => { e.preventDefault(); setExportText(undefined); }}>
            <h3 style={{ margin: 0 }}>Copia la lista</h3>
            <textarea readOnly rows={10} value={exportText} onFocus={e => e.currentTarget.select()} />
            <div className="row"><button className="primary">Cerrar</button></div>
          </form>
        </dialog>
      )}

      {adding && (
        <dialog open ref={el => { if (el && !el.open) el.showModal(); }} onClose={() => setAdding(false)}>
          <form onSubmit={addRestaurant}>
            <h3 style={{ margin: 0 }}>Proponer restaurante</h3>
            <input name="name" placeholder="Nombre" required />
            <input name="city" placeholder="Ciudad" required />
            <input name="address" placeholder="Dirección" required />
            <input name="cuisine" placeholder="Tipo de cocina" required />
            <div className="row">
              <input name="lat" type="number" step="any" placeholder="Latitud" required defaultValue="41.3874" />
              <input name="lng" type="number" step="any" placeholder="Longitud" required defaultValue="2.1686" />
            </div>
            <select name="level" defaultValue="1">
              {([1, 2, 3] as SafetyLevel[]).map(l => <option key={l} value={l}>{LEVEL_INFO[l].label}</option>)}
            </select>
            <input name="sourceUrl" type="url" placeholder="Enlace a la prueba (web, carta o Instagram del local)" />
            <textarea name="notes" placeholder="¿Qué te consta? (cocina separada, freidora, etc.)" rows={3} />
            <div className="row">
              <button type="button" className="secondary" onClick={() => setAdding(false)}>Cancelar</button>
              <button className="primary">Añadir</button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
