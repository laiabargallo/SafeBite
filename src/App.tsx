import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { User } from "@supabase/supabase-js";
import { searchGlutenFree } from "./osm";
import { Icon, Logo } from "./Icons";
import GMap, { type MapCtl } from "./GMap";
import GoogleBox, { GIcon, Highlight } from "./GoogleBox";
import { autocomplete, discoverGoogle, fetchPhoto, geocode, googleEnabled, googleErrorKey, googleMapsEnabled, photoLimit, placeById, resolvePhoto, proposalFrom, type Proposal, searchByName, type Candidate, type Photo, type SearchHit, type Signal } from "./google";
import Admin from "./Admin";
import { EvidenceView, ReportDialog, ReviewPill } from "./VerificationBox";
import { adminList, cloudEnabled, DUPLICATE_PLACE, fetchApproved, isAdmin, LEVEL0_UNSUPPORTED, providers, signIn, signInGoogle, signOut, submitPlace, watchUser } from "./cloud";
import { LEVEL_COLOR, type Restaurant, type SafetyLevel } from "./types";
import { classifyCandidate, countByGoogle, countByLevel, countByTrust, describe, googleState, matchesFilters, trustOf, verificationOf, type Description, type GoogleFilter, type Trust, type TrustFilter, type Verification } from "./classification";
import { sourcesText, trustText } from "./labels";
import { LANGS, setLang, t, useLang, type Key, type Lang, type Vars } from "./i18n";

type Status = { k: Key; v?: Vars };

// Abre el cuadro como modal real: centrado, con fondo oscuro y por encima del mapa.
const openModal = (el: HTMLDialogElement | null) => { if (el && !el.open) el.showModal(); };

function FlyTo({ r }: { r?: Restaurant }) {
  const map = useMap();
  if (r) map.flyTo([r.lat, r.lng], 16, { duration: 0.6 });
  return null;
}

function GrabMap({ mapRef }: { mapRef: React.MutableRefObject<MapCtl | null> }) {
  const map = useMap();
  mapRef.current = {
    getCenter: () => map.getCenter(),
    getRadiusM: () => { const b = map.getBounds(); return Math.min(Math.max(b.getNorthEast().distanceTo(b.getCenter()), 5000), 50000); },
    setView: (lat, lng, z) => { map.setView([lat, lng], z); },
    setZoom: z => { map.setZoom(z); },
  };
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

const CITIES: { name: Record<Lang, string>; lat: number; lng: number }[] = [
  { name: { es: "Barcelona", ca: "Barcelona", en: "Barcelona", fr: "Barcelone" }, lat: 41.3874, lng: 2.1686 },
  { name: { es: "Madrid", ca: "Madrid", en: "Madrid", fr: "Madrid" }, lat: 40.4168, lng: -3.7038 },
  { name: { es: "Valencia", ca: "València", en: "Valencia", fr: "Valence" }, lat: 39.4699, lng: -0.3763 },
  { name: { es: "París", ca: "París", en: "Paris", fr: "Paris" }, lat: 48.8566, lng: 2.3522 },
  { name: { es: "Londres", ca: "Londres", en: "London", fr: "Londres" }, lat: 51.5072, lng: -0.1276 },
  { name: { es: "Roma", ca: "Roma", en: "Rome", fr: "Rome" }, lat: 41.9028, lng: 12.4964 },
  { name: { es: "Lisboa", ca: "Lisboa", en: "Lisbon", fr: "Lisbonne" }, lat: 38.7223, lng: -9.1393 },
  { name: { es: "Nueva York", ca: "Nova York", en: "New York", fr: "New York" }, lat: 40.7128, lng: -74.006 },
];

function Rating({ r, n }: { r?: number; n?: number }) {
  if (r == null) return null;
  return (
    <span className="rating">
      <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path fill="#f5a524" d="M12 2.8l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.6 6.1 20.8l1.2-6.5L2.5 9.7l6.6-.9z" /></svg>
      {r}{n != null && <em>({n})</em>}
    </span>
  );
}

/** Miniatura: foto de Google si hay; si no, una ficha de color con la inicial. La foto lleva siempre el nombre de su autor.
 *  La imagen se pide a Google SOLO cuando la miniatura entra en pantalla (cada foto es una petición facturable). */
function Thumb({ photo, name, color }: { photo?: Photo; name: string; color?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!photo || !box.current) return;
    let dead = false;
    const go = () => { void resolvePhoto(photo.name, 260).then(u => { if (!dead) setSrc(u); }); };
    if (typeof IntersectionObserver === "undefined") { go(); return () => { dead = true; }; }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "120px" });
    io.observe(box.current);
    return () => { dead = true; io.disconnect(); };
  }, [photo]);
  if (photo && src) {
    return (
      <div className="thumbwrap">
        <img className="thumb" src={src} loading="lazy" alt="" />
        {photo.author && <small title={photo.author}>© {photo.author}</small>}
      </div>
    );
  }
  return (
    <div className="thumbwrap" ref={box}>
      <div className="thumb ph" style={{ background: `color-mix(in srgb, ${color ?? "#ffa24c"} 28%, white)` }}>{name.trim().charAt(0).toUpperCase()}</div>
    </div>
  );
}

function Badge({ level }: { level: SafetyLevel }) {
  return <span className="pill" style={{ ["--c" as string]: LEVEL_COLOR[level] }}><i />{t(`level.${level}.label` as Key)}</span>;
}

/** Fiabilidad de la información: cuatro aspectos distintos. Solo "verificado" lleva escudo; lo inferido nunca lleva icono de confirmación. */
function TrustTag({ trust, sources, verification, lang }: { trust: Trust; sources: Description["sources"]; verification?: Verification; lang: Lang }) {
  const icon = trust === "verified" ? <Icon name="shield" size={12} /> : trust === "declared" ? <Icon name="info" size={12} /> : trust === "reviews" ? <GIcon /> : null;
  return <span className={"trust " + trust}>{icon}{trustText(trust, sources, verification, lang)}</span>;
}

function Tags({ d, verification, lang, extra }: { d: Description; verification?: Verification; lang: Lang; extra?: React.ReactNode }) {
  return (
    <div className="pills">
      <Badge level={d.level} />
      <TrustTag trust={d.trust} sources={d.sources} verification={verification} lang={lang} />
      {d.caution && <span className="gsig warn"><Icon name="alert" size={12} />{t("g.cautionTag")}</span>}
      {extra}
    </div>
  );
}

const Notice = () => <p className="notice"><Icon name="alert" size={14} />{t("notice.confirm")}</p>;

type QuickKey = "all" | "verified" | "protocol" | "gf100";
const QUICK: { k: QuickKey; label: Key }[] = [
  { k: "all", label: "chip.all" }, { k: "verified", label: "chip.verified" }, { k: "protocol", label: "chip.protocol" }, { k: "gf100", label: "chip.gf100" },
];

/** Tarjeta compacta del carrusel inferior (móvil): un toque la selecciona; otro toque abre la ficha. */
function RailCard({ id, sel, cls, name, meta, tags, thumb, onPick }: { id: string; sel: boolean; cls: string; name: string; meta: string; tags: React.ReactNode; thumb: React.ReactNode; onPick: (id: string, sel: boolean) => void }) {
  return (
    <article data-rk={id} className={`rcard ${cls}${sel ? " on" : ""}`} onClick={() => onPick(id, sel)}>
      {thumb}
      <div className="rbody"><p className="rk">{meta}</p><h3>{name}</h3>{tags}</div>
      <span className="ropen" aria-hidden="true"><Icon name="chevron" size={18} /></span>
    </article>
  );
}

const TRUST_FILTERS: TrustFilter[] = ["all", "verified", "declared", "reviews", "insufficient"];

export default function App() {
  const lang = useLang();
  const [items, setItems] = useState<Restaurant[]>([]);
  const mapRef = useRef<MapCtl | null>(null);
  const [gmFailed, setGmFailed] = useState(false);
  const useGoogleMap = googleMapsEnabled && !gmFailed;
  const [status, setStatus] = useState<Status>({ k: "status.start" });
  const [loading, setLoading] = useState(false);
  const [moved, setMoved] = useState(false); // el mapa se ha alejado de la última zona buscada
  const lastSearch = useRef<{ lat: number; lng: number } | null>(null);
  const [query, setQuery] = useState("");
  const [minLevel, setMinLevel] = useState<SafetyLevel>(0);
  const [trustFilter, setTrustFilter] = useState<TrustFilter>("all");
  const [googleFilter, setGoogleFilter] = useState<GoogleFilter>("all");
  const [selId, setSelId] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [exportText, setExportText] = useState<string>();
  const [newVersion, setNewVersion] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [reportFor, setReportFor] = useState<Restaurant | null>(null);
  const [loginMsg, setLoginMsg] = useState<{ k: Key; v?: Vars }>();
  const [sending, setSending] = useState(false);
  const [googleOn, setGoogleOn] = useState(false);
  const [cands, setCands] = useState<{ checked: number; found: Candidate[] }>();
  const [photos, setPhotos] = useState<Record<string, Photo | null>>({});
  const [signals, setSignals] = useState<Record<string, Signal>>({});
  const [discovering, setDiscovering] = useState(false);
  const [discErr, setDiscErr] = useState<ReturnType<typeof googleErrorKey>>();
  const [moreGoogle, setMoreGoogle] = useState(false);
  const lastDisc = useRef<{ lat: number; lng: number; r: number; known: Restaurant[] } | null>(null);
  const photoSpent = useRef(0); // miniaturas de sitios conocidos pedidas en esta búsqueda (tope: photoLimit())
  const [hits, setHits] = useState<{ q: string; list: SearchHit[] }>();
  const [nameBusy, setNameBusy] = useState(false);
  const [sugg, setSugg] = useState<{ id: string; text: string }[]>([]);
  const sessionTok = useRef(crypto.randomUUID());
  const [view, setView] = useState<"map" | "list">(() => (window.matchMedia("(max-width: 799px)").matches ? "list" : "map"));
  const [admin, setAdmin] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [pendingN, setPendingN] = useState(0);
  const [prefill, setPrefill] = useState<Proposal>();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);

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
      .then((list: (Omit<Restaurant, "id" | "sources" | "verification"> & { verification?: Verification })[]) => {
        // Solo cuenta como verificado si la entrada trae fecha y nota de la comprobación; si no, es información aportada.
        const curated: Restaurant[] = list.map((x, i) => {
          const v = verificationOf({ verified: Boolean(x.verification), verified_at: x.verification?.at, verification_note: x.verification?.note });
          return { ...x, id: `cur-${i}`, sources: v ? ["safebite"] : ["community"], verification: v };
        });
        setItems(prev => [...curated, ...prev.filter(r => !r.id.startsWith("cur-"))]);
      })
      .catch(() => {});
  }, []);

  // ¿Es la persona administradora? Lo decide la base de datos (RLS), no la web.
  const refreshAdmin = () => adminList("pending").then(l => setPendingN(l.length)).catch(() => {});
  useEffect(() => {
    if (!cloudEnabled || !user) { setAdmin(false); return; }
    isAdmin().then(ok => { setAdmin(ok); if (ok) void refreshAdmin(); });
  }, [user]);
  const reloadCloud = () => fetchApproved().then(list => setItems(prev => [...list, ...prev.filter(r => !r.id.startsWith("cloud-"))])).catch(() => {});

  useEffect(() => {
    // Cuentas y base de datos (solo si están activadas en src/config.ts)
    if (!cloudEnabled) return;
    fetchApproved()
      .then(list => setItems(prev => [...list, ...prev.filter(r => !r.id.startsWith("cloud-"))]))
      .catch(() => {});
    let stop = () => {};
    watchUser(u => { setUser(u); if (u) setLoginOpen(false); if (!u) setAdmin(false); }).then(s => { stop = s; }).catch(() => {});
    return () => stop();
  }, []);

  useEffect(() => {
    if (cloudEnabled && loginOpen) providers().then(p => setGoogleOn(p.google));
  }, [loginOpen]);

  async function googleLogin() {
    try {
      await signInGoogle(); // redirige a Google
    } catch (err) {
      setLoginMsg({ k: "login.error", v: { detail: err instanceof Error ? err.message : String(err) } });
    }
  }

  async function openAdd(pf?: Proposal) {
    if (cloudEnabled && !user) { setPrefill(pf); setLoginMsg(undefined); setLoginOpen(true); return; }
    if (pf && pf.lat == null) {
      // coordenadas de OpenStreetMap a partir de la dirección (no se copian de Google)
      setStatus({ k: "form.preparing" });
      const g = await geocode(pf, lang);
      pf = { ...pf, lat: g?.lat, lng: g?.lng };
    }
    setPrefill(pf);
    setAdding(true);
  }

  const propose = (x: { name: string; address: string; kind?: string; gid?: string }) => openAdd(proposalFrom(x, lang));

  /** Descubrimiento en Google. Por defecto UNA petición; con `expand` (botón «buscar más») pide otro lote. */
  async function discover(lat: number, lng: number, known: Restaurant[], radiusM?: number, expand = false) {
    if (!googleEnabled) return;
    setDiscovering(true);
    setDiscErr(undefined);
    try {
      // Tras mover el mapa por código sus límites aún no se han actualizado: se usa un radio fijo.
      const r = radiusM ?? lastDisc.current?.r ?? mapRef.current?.getRadiusM() ?? 15000;
      lastDisc.current = { lat, lng, r, known };
      const res = await discoverGoogle(lat, lng, r, lang, known, { expand });
      setMoreGoogle(res.more);
      setCands(res);
      setSignals(prev => ({ ...prev, ...res.matched }));
    } catch (err) {
      setDiscErr(googleErrorKey(err));
    } finally {
      setDiscovering(false);
    }
  }

  const searchMoreGoogle = () => { const d = lastDisc.current; if (d) void discover(d.lat, d.lng, d.known, d.r, true); };
  const goCity = (c: { lat: number; lng: number }) => { mapRef.current?.setView(c.lat, c.lng, 13); void load(c.lat, c.lng, false, 5000); };

  // En el móvil, al elegir un sitio de la lista se pasa al mapa para ver dónde está.
  useEffect(() => {
    // el carrusel sigue a la selección (pin o tarjeta)
    if (!selId) return;
    const rail = railRef.current, card = rail?.querySelector<HTMLElement>(`[data-rk="${CSS.escape(selId)}"]`);
    if (rail && card) rail.scrollTo({ left: card.offsetLeft - (rail.clientWidth - card.offsetWidth) / 2, behavior: "smooth" });
  }, [selId]);
  const pick = (id: string) => { setSelId(id); if (window.matchMedia("(max-width: 799px)").matches) setView("map"); };

  // La lista se desplaza sola hasta el sitio elegido (en el mapa o en la lista) para saber cuál es.
  useEffect(() => {
    if (!selId) return;
    document.querySelector(`[data-key="${CSS.escape(selId)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selId]);

  // Muestra lo encontrado: si es una ciudad/pueblo, el mapa va allí y busca; si es un local, sale en la lista.
  function showHits(q: string, list: SearchHit[]) {
    setSugg([]);
    const first = list[0];
    if (first?.area) {
      setQuery("");
      mapRef.current?.setView(first.lat, first.lng, 13);
      void load(first.lat, first.lng, false, 5000);
    } else {
      setHits({ q, list: list.filter(h => !h.area) });
      if (list[0]) { mapRef.current?.setView(list[0].lat, list[0].lng, 15); setSelId("h" + list[0].gid); }
    }
  }

  // Clic en un negocio cualquiera del mapa: sale su ficha con el botón de proponer
  async function poiClick(placeId: string) {
    try {
      const hit = await placeById(placeId, crypto.randomUUID(), lang);
      if (!hit) return;
      setHits({ q: hit.name, list: [hit] });
      setSelId("h" + hit.gid);
    } catch (err) {
      setDiscErr(googleErrorKey(err));
    }
  }

  // Enter en el buscador
  async function searchName(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q || !googleEnabled) return;
    setNameBusy(true);
    setHits(undefined);
    try {
      const c = mapRef.current?.getCenter() ?? { lat: 41.3874, lng: 2.1686 };
      showHits(q, await searchByName(q, c.lat, c.lng, lang));
    } catch (err) {
      setDiscErr(googleErrorKey(err));
    } finally {
      setNameBusy(false);
    }
  }

  // Sugerencias mientras se escribe (espera 300 ms y mínimo 3 letras para no gastar peticiones)
  useEffect(() => {
    const q = query.trim();
    if (!googleEnabled || q.length < 3) { setSugg([]); return; }
    const h = setTimeout(async () => {
      try {
        const c = mapRef.current?.getCenter() ?? { lat: 41.3874, lng: 2.1686 };
        setSugg((await autocomplete(q, sessionTok.current, c.lat, c.lng, lang)).slice(0, 5));
      } catch { setSugg([]); }
    }, 300);
    return () => clearTimeout(h);
  }, [query, lang]);

  async function pickSuggestion(sg: { id: string; text: string }) {
    setSugg([]);
    setQuery(sg.text);
    setNameBusy(true);
    setHits(undefined);
    try {
      const hit = await placeById(sg.id, sessionTok.current, lang);
      sessionTok.current = crypto.randomUUID(); // la sesión termina al elegir
      if (hit) showHits(sg.text, [hit]);
    } catch (err) {
      setDiscErr(googleErrorKey(err));
    } finally {
      setNameBusy(false);
    }
  }

  async function sendLink(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email"));
    setSending(true);
    setLoginMsg({ k: "login.sending" });
    try {
      await signIn(email);
      setLoginMsg({ k: "login.sent" });
    } catch (err) {
      setLoginMsg({ k: "login.error", v: { detail: err instanceof Error ? err.message : String(err) } });
    } finally {
      setSending(false);
    }
  }

  // Clasificación (nivel declarado) y fiabilidad son filtros independientes. Los sitios de Google tienen nivel 0.
  const describeCand = (c: Candidate): Description => { const k = classifyCandidate(c); return { level: k.level, trust: k.trust, sources: ["google"], caution: k.caution }; };
  const candRow = (c: Candidate) => ({ level: 0 as SafetyLevel, trust: classifyCandidate(c).trust, google: googleState(c) });
  const rows = useMemo(
    () => [...items.map(r => ({ level: r.level, trust: trustOf(r), google: googleState(signals[r.id]) })), ...(cands?.found ?? []).map(candRow)],
    [items, cands, signals],
  );
  const filters = useMemo(() => ({ minLevel, trust: trustFilter, google: googleFilter }), [minLevel, trustFilter, googleFilter]);
  const quick: QuickKey | "" = googleFilter !== "all" ? "" : trustFilter === "verified" && minLevel === 0 ? "verified" : trustFilter === "all" && minLevel === 2 ? "protocol" : trustFilter === "all" && minLevel === 3 ? "gf100" : trustFilter === "all" && minLevel === 0 ? "all" : "";
  const activeFilterN = (minLevel > 0 ? 1 : 0) + (trustFilter !== "all" ? 1 : 0) + (googleFilter !== "all" ? 1 : 0);
  const applyQuick = (k: QuickKey) => { setGoogleFilter("all"); setMinLevel(k === "protocol" ? 2 : k === "gf100" ? 3 : 0); setTrustFilter(k === "verified" ? "verified" : "all"); };
  const onRail = (id: string, sel: boolean) => { if (sel) setView("list"); else setSelId(id); };
  // Contadores y filas visibles usan SIEMPRE matchesFilters: lo que dice el número es lo que se ve.
  const levelCounts = useMemo(() => countByLevel(rows, filters), [rows, filters]);
  const trustCounts = useMemo(() => countByTrust(rows, filters), [rows, filters]);
  const googleCounts = useMemo(() => countByGoogle(rows, filters), [rows, filters]);
  const shownCands = useMemo(
    () => (cands?.found ?? []).filter(c => matchesFilters(candRow(c), filters)),
    [cands, filters],
  );

  const filtered = useMemo(
    () => items.filter(r =>
      matchesFilters({ level: r.level, trust: trustOf(r), google: googleState(signals[r.id]) }, filters) &&
      (r.name + r.cuisine + r.city).toLowerCase().includes(query.toLowerCase())),
    [items, query, filters, signals],
  );
  const selected = items.find(r => r.id === selId);

  // Fotos de Google para los sitios de la lista (de 3 en 3 y como mucho 40, para controlar el gasto)
  useEffect(() => {
    if (!googleEnabled) return;
    const todo = filtered.filter(r => !(r.id in photos)).slice(0, Math.max(0, photoLimit() - photoSpent.current));
    if (!todo.length) return;
    photoSpent.current += todo.length;
    let dead = false;
    (async () => {
      for (let i = 0; i < todo.length && !dead; i += 3) {
        const got = await Promise.all(todo.slice(i, i + 3).map(async r => [r.id, await fetchPhoto(r, lang)] as const));
        if (!dead) setPhotos(p => ({ ...p, ...Object.fromEntries(got) }));
      }
    })();
    return () => { dead = true; };
  }, [filtered, lang]); // eslint-disable-line react-hooks/exhaustive-deps


  async function load(lat: number, lng: number, fly: boolean, radiusM?: number) {
    lastSearch.current = { lat, lng };
    photoSpent.current = 0;
    setMoved(false);
    setLoading(true);
    if (window.matchMedia("(max-width: 799px)").matches) setView("map");
    let found: Restaurant[] = [];
    try {
      if (fly) mapRef.current?.setView(lat, lng, 14);
      let usedKm = 0;
      for (const km of [3, 10, 30]) {
        setStatus({ k: "status.searching", v: { km } });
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
        setStatus({ k: "status.found", v: { n: found.length, km: usedKm } });
        if (usedKm > 3) mapRef.current?.setZoom(usedKm === 10 ? 12 : 10);
      } else {
        setStatus({ k: "status.none" });
      }
    } catch (e) {
      setStatus({ k: "status.error", v: { detail: e instanceof Error ? e.message : String(e) } });
    } finally {
      setLoading(false);
      // El descubrimiento en Google va aparte: se lanza aunque OpenStreetMap haya fallado.
      void discover(lat, lng, [...items.filter(r => !r.id.startsWith("osm-")), ...found], radiusM);
    }
  }

  async function copyList() {
    const rows = filtered.map(r => [
      r.name, r.address, r.city, t(`level.${r.level}.label` as Key), `${trustText(trustOf(r), r.sources, r.verification, lang)} (${sourcesText(r.sources)})`,
      r.sourceUrl ?? "", `${r.lat.toFixed(5)},${r.lng.toFixed(5)}`,
    ].join("\t"));
    const header = t("csv.header").split("|").join("\t");
    const text = [header, ...rows].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setStatus({ k: "status.copied", v: { n: rows.length } });
    } catch {
      setExportText(text); // el navegador no deja copiar: se muestra para copiar a mano
    }
  }

  function nearMe() {
    if (!navigator.geolocation) return setStatus({ k: "status.noGeo" });
    setStatus({ k: "status.locating" });
    navigator.geolocation.getCurrentPosition(
      pos => load(pos.coords.latitude, pos.coords.longitude, true, 5000),
      () => setStatus({ k: "status.geoFail" }),
      { enableHighAccuracy: false, timeout: 10000 },
    );
  }

  // Avisa (resaltando el botón) cuando el mapa se ha movido lejos de la última zona buscada.
  useEffect(() => {
    const iv = setInterval(() => {
      const a = lastSearch.current, c = mapRef.current?.getCenter();
      if (!a || !c) return;
      const dy = (c.lat - a.lat) * 111, dx = (c.lng - a.lng) * 111 * Math.cos(a.lat * Math.PI / 180);
      setMoved(Math.hypot(dx, dy) > 1.5);
    }, 700);
    return () => clearInterval(iv);
  }, []);

  function searchHere() {
    const c = mapRef.current?.getCenter();
    if (c) load(c.lat, c.lng, false);
  }

  async function addRestaurant(e: React.FormEvent<HTMLFormElement>) {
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
      sources: ["community"], // las propuestas nuevas nunca nacen verificadas
      notes: String(f.get("notes")),
      sourceUrl: String(f.get("sourceUrl") || "") || undefined,
      googlePlaceId: prefill?.googlePlaceId,
    };
    if (cloudEnabled) {
      // Con cuentas activadas: se envía como pendiente y no sale en el mapa hasta que se apruebe.
      try {
        await submitPlace(r);
        setAdding(false);
        setStatus({ k: "submit.thanks" });
      } catch (err) {
        const m = err instanceof Error ? err.message : String(err);
        setStatus(m === DUPLICATE_PLACE ? { k: "submit.duplicate" } : m === LEVEL0_UNSUPPORTED ? { k: "submit.needsMigration" } : { k: "submit.error", v: { detail: m } });
      }
      return;
    }
    setItems(prev => [r, ...prev]);
    setAdding(false);
    setSelId(r.id);
  }

  return (
    <>
      {newVersion && (
        <div className="update-banner">
          {t("update.text")}
          <button onClick={() => { const u = new URL(location.href); u.searchParams.set("v", String(Date.now())); location.replace(u.toString()); }}>{t("update.btn")}</button>
        </div>
      )}
      <main className={"v-" + view}>
        <aside className="panel">
          <header className="gh-head">
            <div className="brand"><Logo size={30} /><span className="wordmark">Glu<b>Here</b></span></div>
            <form className="searchform" onSubmit={searchName}>
              <label className="searchbox">
                <Icon name="search" size={18} />
                <input type="search" placeholder={t("searchPlaceholder")} value={query} onChange={e => setQuery(e.target.value)} onBlur={() => setTimeout(() => setSugg([]), 150)} />
              </label>
              <button type="button" className="fbtn" aria-haspopup="dialog" aria-label={t("filters.title")} onClick={() => setFiltersOpen(true)}>
                <Icon name="sliders" size={20} />{activeFilterN > 0 && <b>{activeFilterN}</b>}
              </button>
              {sugg.length > 0 && (
                <ul className="suggest">
                  {sugg.map(sg => <li key={sg.id}><button type="button" onMouseDown={e => e.preventDefault()} onClick={() => pickSuggestion(sg)}><Icon name="pin" size={16} />{sg.text}</button></li>)}
                </ul>
              )}
            </form>
          </header>
          <div className="chips" role="group" aria-label={t("filters.title")}>
            {QUICK.map(q => <button key={q.k} aria-pressed={quick === q.k} onClick={() => applyQuick(q.k)}>{q.k === "verified" && <Icon name="shield" size={15} />}{t(q.label)}</button>)}
          </div>
        <section className="list">
          <p className="hint"><Icon name="alert" size={13} />{t("notice.confirm")} · <a href="./privacidad.html" target="_blank" rel="noreferrer">{t("privacy")}</a></p>
          <div className="list-head">
            <span className="status">{status.k === "status.start" ? "" : t(status.k, status.v)}</span>
            <button className="linkbtn" disabled={filtered.length === 0} onClick={copyList}>{t("copyList", { n: filtered.length })}</button>
          </div>
          {nameBusy && <p className="muted" style={{ padding: "8px 16px" }}>{t("g.searching")}</p>}
          {hits && (
            <>
              <h3 className="section-title"><GIcon /> {t("g.searchTitle", { q: hits.q })}</h3>
              {hits.list.length === 0 && <p className="muted" style={{ padding: "4px 16px" }}>{t("g.noHits")}</p>}
              {hits.list.map(h => {
                const sel = selId === "h" + h.gid;
                const pf = proposalFrom(h, lang);
                return (
                  <div key={h.gid} data-key={"h" + h.gid} className={"card cand" + (sel ? " sel" : "")} onClick={() => pick("h" + h.gid)}>
                    <div className="card-main">
                      <div className="card-body">
                        <h3>{h.name}</h3>
                        <div className="meta">{[pf.address, pf.city].filter(Boolean).join(", ")}</div>
                      </div>
                      <Thumb photo={h.photo} name={h.name} />
                    </div>
                    {sel && (
                      <div className="card-more">
                        <GoogleBox r={{ id: "g-" + h.gid, name: h.name, city: "", address: h.address, lat: h.lat, lng: h.lng, cuisine: "", level: 0, sources: ["google"], notes: "" }} />
                        <div className="row">
                          <button className="chip" onClick={e => { e.stopPropagation(); propose(h); }}><Icon name="plus" size={14} />{t("g.propose")}</button>
                          {h.mapsUri && <a href={h.mapsUri} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{t("g.open")}</a>}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
          {discovering && <p className="muted" style={{ padding: "8px 16px" }}>{t("g.discovering")}</p>}
          {discErr && <p className="muted" role="status" style={{ padding: "8px 16px" }}>{t(discErr)}</p>}
          {shownCands.length > 0 && (
            <>
              <h3 className="section-title"><GIcon /> {t("g.candTitle")} · {shownCands.length}</h3>
              {shownCands.map(c => {
                const sel = selId === c.gid;
                const pf = proposalFrom(c, lang);
                return (
                  <div key={c.gid} data-key={c.gid} className={"card cand" + (sel ? " sel" : "")} onClick={() => pick(c.gid)}>
                    <div className="card-main">
                      <div className="card-body">
                        <h3>{c.name}</h3>
                        <div className="meta"><Rating r={c.rating} n={c.ratingCount} />{[pf.address, pf.city].filter(Boolean).join(", ")}</div>
                        <Tags d={describeCand(c)} lang={lang} extra={c.shop && <span className="gsig shop">{t("g.shop")}</span>} />
                        {c.possibleDuplicateOf && <p className="dupnote"><Icon name="alert" size={12} />{t("g.possibleDup", { name: c.possibleDuplicateOf })}</p>}
                        <p className="gcount">{c.analyzed > 0 ? t("g.mentionsOf", { n: c.mentions, m: c.analyzed }) : t("g.returnedOnly")}</p>
                        {!sel && c.reviews[0] && <p className="snip"><Highlight text={c.reviews[0].text} /></p>}
                      </div>
                      <Thumb photo={c.photo} name={c.name} color={LEVEL_COLOR[0]} />
                    </div>
                    {sel && (
                      <div className="card-more">
                        {c.reviews.length > 0 && <p className="testimony">{t("g.testimony")}</p>}
                        {c.reviews.slice(0, 3).map((v, i) => (
                          <blockquote key={i} className={"greview" + (v.caution ? " caution" : "")} style={{ marginInline: 0 }}>
                            {v.caution && <b className="cautiontag"><Icon name="alert" size={12} />{t("g.cautionReview")}</b>}
                            <p><Highlight text={v.text} /></p>
                            <small>
                              {v.rating != null && "★".repeat(Math.round(v.rating)) + " · "}
                              {v.authorUri ? <a href={v.authorUri} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{v.author}</a> : v.author}
                              {v.when && ` · ${v.when}`}
                            </small>
                          </blockquote>
                        ))}
                        <div className="row">
                          <button className="chip" onClick={e => { e.stopPropagation(); propose(c); }}><Icon name="plus" size={14} />{t("g.propose")}</button>
                          {c.mapsUri && <a href={c.mapsUri} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{t("g.open")}</a>}
                        </div>
                        <Notice />
                        <p className="src">{t("g.candNote")}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
          {googleEnabled && moreGoogle && !discovering && (
            <p style={{ padding: "8px 16px" }}><button className="chip" onClick={searchMoreGoogle}><GIcon /> {t("g.more")}</button></p>
          )}
          {filtered.length === 0 && items.length > 0 && <p className="muted" style={{ padding: "12px 16px" }}>{t("list.noResults")}</p>}
          {items.length === 0 && !(cands && cands.found.length) && !hits && (
            <div className="hero">
              <h2>{t("hero.title")}</h2>
              <p className="hero-text">{t("hero.text")}</p>
              <div className="hero-cta">
                <button className="btn big" disabled={loading} onClick={nearMe}><Icon name="locate" size={18} />{t("nearMe")}</button>

              </div>
              <p className="hero-try">{t("hero.try")}</p>
              <div className="city-row">
                {CITIES.map(c => <button key={c.name.en} className="city" disabled={loading} onClick={() => goCity(c)}>{c.name[lang]}</button>)}
              </div>
              <p className="honest">{t("hero.honest")}</p>
            </div>
          )}
          {filtered.length > 0 && <h3 className="section-title">GluHere · {filtered.length}</h3>}
          {filtered.map(r => {
            const sel = r.id === selId;
            return (
              <div key={r.id} data-key={r.id} className={"card lv" + r.level + (sel ? " sel" : "")} onClick={() => pick(r.id)}>
                <div className="card-main">
                  <div className="card-body">
                    <h3>{r.name}{r.verification && <span className="verified" title={t("trustf.verified")}><Icon name="shield" size={15} /></span>}</h3>
                    <div className="meta">{[r.cuisine, r.city].filter(Boolean).join(" · ")}</div>
                    {(r.review?.status === "review_due" || r.review?.status === "expired" || r.review?.expiringSoon) && <p style={{ margin: "4px 0 0" }}><ReviewPill r={r} lang={lang} /></p>}
                    <Tags d={describe(r, signals[r.id])} verification={r.verification} lang={lang}
                      extra={signals[r.id] && signals[r.id].analyzed > 0 && <span className="gsig"><GIcon />{t("g.mentionsOf", { n: signals[r.id].mentions, m: signals[r.id].analyzed })}</span>} />
                  </div>
                  <Thumb photo={photos[r.id] ?? undefined} name={r.name} color={LEVEL_COLOR[r.level]} />
                </div>
                {sel && (
                  <div className="card-more">
                    {r.notes && <p className="note">{r.notes}</p>}
                    <p className="src">
                      {t("card.source", { s: sourcesText(describe(r, signals[r.id]).sources) })}
                      {r.sourceUrl && <> · <a href={r.sourceUrl} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{t("card.proof")}</a></>}
                    </p>
                    <EvidenceView r={r} lang={lang} googleCaution={(signals[r.id]?.cautions ?? 0) > 0} />
                    <Notice />
                    {cloudEnabled && r.id.startsWith("cloud-") && (
                      <p><button className="linkbtn" onClick={e => { e.stopPropagation(); if (!user) { setLoginMsg({ k: "report.needLogin" }); setLoginOpen(true); } else setReportFor(r); }}><Icon name="alert" size={13} /> {t("report.button")}</button></p>
                    )}
                    <GoogleBox r={r} />
                  </div>
                )}
              </div>
            );
          })}
          <div className="build">v{__BUILD__}</div>
        </section>
        </aside>
        <section className="map">
          {useGoogleMap ? (
            <>
              <GMap items={filtered} cands={[...shownCands, ...(hits?.list ?? []).map(h => ({ gid: "h" + h.gid, photo: h.photo, name: h.name, address: h.address, lat: h.lat, lng: h.lng, mapsUri: h.mapsUri, analyzed: 0, mentions: 0, cautions: 0, shop: false, reviews: [] }))]} selId={selId} onSelect={pick} onPropose={propose} onPoi={poiClick} ctl={mapRef} onFail={() => setGmFailed(true)} />
              <div className="osm-credit">{t("map.osm")}</div>
            </>
          ) : (
          <MapContainer center={[41.3874, 2.1686]} zoom={13} style={{ height: "100%" }}>
              <TileLayer attribution='&copy; OpenStreetMap' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <GrabMap mapRef={mapRef} />
              <FlyTo r={selected} />
              {filtered.map(r => (
                <CircleMarker key={r.id} center={[r.lat, r.lng]} radius={r.id === selId ? 12 : 9}
                  pathOptions={{ color: "#fff", weight: 2, fillColor: LEVEL_COLOR[r.level], fillOpacity: 1 }}
                  eventHandlers={{ click: () => setSelId(r.id) }}>
                  <Popup><b>{r.name}</b><br />{t(`level.${r.level}.desc` as Key)}<br />{r.address || t("noAddress")}<br /><small>{trustText(trustOf(r), r.sources, r.verification, lang)}</small></Popup>
                </CircleMarker>
              ))}
            </MapContainer>
          )}
          <div className="map-top"><button className={"float-btn" + (moved ? " alert" : "")} disabled={loading} onClick={searchHere}><Icon name="search" size={16} />{t("searchHere")}</button></div>
          <div className="rail" ref={railRef} role="group" aria-label={t("view.list")}>
            {filtered.map(r => <RailCard key={r.id} id={r.id} sel={r.id === selId} cls={"lv" + r.level} name={r.name} meta={[r.cuisine, r.city].filter(Boolean).join(" · ")} onPick={onRail}
              tags={<Tags d={describe(r, signals[r.id])} verification={r.verification} lang={lang} />} thumb={<Thumb photo={photos[r.id] ?? undefined} name={r.name} color={LEVEL_COLOR[r.level]} />} />)}
            {shownCands.map(c => <RailCard key={c.gid} id={c.gid} sel={c.gid === selId} cls="cand" name={c.name} meta={[proposalFrom(c, lang).address, proposalFrom(c, lang).city].filter(Boolean).join(", ")} onPick={onRail}
              tags={<Tags d={describeCand(c)} lang={lang} />} thumb={<Thumb photo={c.photo} name={c.name} color={LEVEL_COLOR[0]} />} />)}
          </div>
          <button className="locate" aria-label={t("nearMe")} title={t("nearMe")} disabled={loading} onClick={nearMe}><Icon name="locate" size={20} /></button>
        </section>
      </main>
      <nav className="dock" aria-label={t("app.subtitle")}>
        <button className="dock-map" aria-current={view === "map" ? "page" : undefined} onClick={() => setView("map")}><Icon name="map" size={22} /><span>{t("view.map")}</span></button>
        <button className="dock-list" aria-current={view === "list" ? "page" : undefined} onClick={() => setView("list")}><Icon name="list" size={22} /><span>{t("view.list")} · {filtered.length + shownCands.length}</span></button>
        <button onClick={() => void openAdd()}><Icon name="plus" size={22} /><span>{t("add")}</span></button>
        <button onClick={() => setProfileOpen(true)}><Icon name="user" size={22} /><span>{t("profile")}</span></button>
      </nav>



      {filtersOpen && (
        <dialog className="sheet" ref={openModal} onClose={() => setFiltersOpen(false)}>
          <div className="sheet-head"><h3>{t("filters.title")}</h3><button className="icb" aria-label={t("close")} onClick={() => setFiltersOpen(false)}><Icon name="close" size={22} /></button></div>
<div className="seggroups">
        <div className="seg" role="group" aria-label={t("filter.levelLabel")}>
          {([0, 1, 2, 3] as SafetyLevel[]).map(l => (
            <button key={l} className={minLevel === l ? "on" : ""} onClick={() => setMinLevel(l)}>
              {t(l === 0 ? "filter.all" : l === 1 ? "filter.options" : l === 2 ? "filter.protocol" : "filter.gf100")}<b>{levelCounts[l]}</b>
            </button>
          ))}
        </div>
        {googleEnabled && (
          <div className="seg googleseg" role="group" aria-label={t("filter.googleLabel")}>
            {(["all", "mentions", "none"] as GoogleFilter[]).map(k => (
              <button key={k} className={googleFilter === k ? "on" : ""} onClick={() => setGoogleFilter(k)}>
                {t(`googlef.${k}` as Key)}<b>{googleCounts[k]}</b>
              </button>
            ))}
          </div>
        )}
        <div className="seg trustseg" role="group" aria-label={t("filter.trustLabel")}>
          {TRUST_FILTERS.map(k => (
            <button key={k} className={trustFilter === k ? "on" : ""} onClick={() => setTrustFilter(k)}>
              {t(`trustf.${k}` as Key)}<b>{trustCounts[k]}</b>
            </button>
          ))}
        </div>
      </div>
          <div className="sheet-foot">
            <button className="secondary" onClick={() => { setMinLevel(0); setTrustFilter("all"); setGoogleFilter("all"); }}>{t("filters.clear")}</button>
            <button className="primary" onClick={() => setFiltersOpen(false)}>{t("filters.show", { n: filtered.length + shownCands.length })}</button>
          </div>
        </dialog>
      )}

      {profileOpen && (
        <dialog className="sheet" ref={openModal} onClose={() => setProfileOpen(false)}>
          <div className="sheet-head"><h3>{t("profile")}</h3><button className="icb" aria-label={t("close")} onClick={() => setProfileOpen(false)}><Icon name="close" size={22} /></button></div>
          <label className="lbl">{t("lang.label")}
            <select className="lang" value={lang} onChange={e => setLang(e.target.value as typeof lang)}>
              {LANGS.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </label>
          <div className="profile-actions">
            {admin && <button className="secondary" onClick={() => { setProfileOpen(false); setAdminOpen(true); }}><Icon name="shield" size={16} /> Moderar{pendingN > 0 && <span className="badge-n">{pendingN}</span>}</button>}
            {cloudEnabled && (user
              ? <button className="secondary" title={user.email ?? ""} onClick={() => { signOut(); setProfileOpen(false); }}>{t("login.signout")}</button>
              : <button className="primary" onClick={() => { setProfileOpen(false); setLoginMsg(undefined); setLoginOpen(true); }}>{t("signin")}</button>)}
          </div>
          <p className="muted"><a href="./privacidad.html" target="_blank" rel="noreferrer">{t("privacy")}</a> · v{__BUILD__}</p>
        </dialog>
      )}

      {adminOpen && admin && <Admin onClose={() => setAdminOpen(false)} onChanged={() => { void reloadCloud(); void refreshAdmin(); }} />}

      {exportText && (
        <dialog ref={openModal} onClose={() => setExportText(undefined)}>
          <form onSubmit={e => { e.preventDefault(); setExportText(undefined); }}>
            <h3 style={{ margin: 0 }}>{t("export.title")}</h3>
            <textarea readOnly rows={10} value={exportText} onFocus={e => e.currentTarget.select()} />
            <div className="row"><button className="primary">{t("close")}</button></div>
          </form>
        </dialog>
      )}

      {reportFor && <ReportDialog r={reportFor} dialogRef={openModal} onClose={() => setReportFor(null)} />}

      {loginOpen && !user && (
        <dialog ref={openModal} onClose={() => setLoginOpen(false)}>
          <form onSubmit={sendLink}>
            <h3 style={{ margin: 0 }}>{t("login.title")}</h3>
            {googleOn && (
              <>
                <button type="button" className="google-btn" onClick={googleLogin}>
                  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
                  {t("login.google")}
                </button>
                <div className="or"><span>{t("login.or")}</span></div>
              </>
            )}
            <p className="muted" style={{ margin: 0 }}>{t("login.text")}</p>
            <input name="email" type="email" placeholder={t("login.email")} required autoFocus />
            {loginMsg && <p className="muted" style={{ margin: 0 }}>{t(loginMsg.k, loginMsg.v)}</p>}
            <div className="row">
              <button type="button" className="secondary" onClick={() => setLoginOpen(false)}>{t("close")}</button>
              <button className="primary" disabled={sending}>{t(sending ? "login.sending" : "login.send")}</button>
            </div>
          </form>
        </dialog>
      )}

      {adding && (
        <dialog ref={openModal} onClose={() => setAdding(false)}>
          <form onSubmit={addRestaurant}>
            <h3 style={{ margin: 0 }}>{t("form.title")}</h3>
            <input name="name" placeholder={t("form.name")} required defaultValue={prefill?.name} />
            <input name="city" placeholder={t("form.city")} required defaultValue={prefill?.city} />
            <input name="address" placeholder={t("form.address")} required defaultValue={prefill?.address} />
            <input name="cuisine" placeholder={t("form.cuisine")} required defaultValue={prefill?.cuisine} />
            <div className="row">
              <input name="lat" type="number" step="any" placeholder={t("form.lat")} required defaultValue={(prefill?.lat ?? mapRef.current?.getCenter().lat)?.toFixed(5) ?? "41.3874"} />
              <input name="lng" type="number" step="any" placeholder={t("form.lng")} required defaultValue={(prefill?.lng ?? mapRef.current?.getCenter().lng)?.toFixed(5) ?? "2.1686"} />
            </div>
            <select name="level" defaultValue={String(prefill?.level ?? 0)}>
              {([0, 1, 2, 3] as SafetyLevel[]).map(l => <option key={l} value={l}>{t(`level.${l}.label` as Key)}</option>)}
            </select>
            <p className="muted form-hint">{t("form.levelHint")}</p>
            <input name="sourceUrl" type="url" placeholder={t("form.proof")} defaultValue={prefill?.sourceUrl} />
            <textarea name="notes" placeholder={t("form.notes")} rows={3} />
            <div className="row">
              <button type="button" className="secondary" onClick={() => setAdding(false)}>{t("form.cancel")}</button>
              <button className="primary">{t("form.submit")}</button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
