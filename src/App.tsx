import { uuid } from "./uuid";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { User } from "@supabase/supabase-js";
import { searchGlutenFree } from "./osm";
import { Icon, Logo } from "./Icons";
import { Detail, PlaceCard, RailCard, Slide, Thumb, type Entry } from "./ui";
import { distKm, fmtKm } from "./geo";
import GMap, { type MapCtl } from "./GMap";
import GoogleBox, { GIcon, Highlight } from "./GoogleBox";
import { autocomplete, discoverGoogle, fetchPhoto, geocode, googleEnabled, googleErrorKey, googleMapsEnabled, photoLimit, placeById, proposalFrom, type Proposal, searchByName, type Candidate, type Photo, type SearchHit, type Signal } from "./google";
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

/** Chincheta en píldora (Leaflet): distancia al centro de la búsqueda, ✓ si está verificado. */
function pillIcon(km: string, level: SafetyLevel, verified: boolean, selected: boolean) {
  return L.divIcon({ className: "pillwrap", iconSize: [0, 0], html: `<span class="pp lv${level}${selected ? " sel" : ""}${verified ? " ver" : ""}">${verified ? "✓ " : ""}${km || "·"}${km ? "<small>km</small>" : ""}</span>` });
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


/** Miniatura: foto de Google si hay; si no, una ficha de color con la inicial. La foto lleva siempre el nombre de su autor.
 *  La imagen se pide a Google SOLO cuando la miniatura entra en pantalla (cada foto es una petición facturable). */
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
  const sessionTok = useRef(uuid());
  const [view, setView] = useState<"map" | "list">("list");
  const [admin, setAdmin] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [pendingN, setPendingN] = useState(0);
  const [prefill, setPrefill] = useState<Proposal>();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);
  const [origin, setOrigin] = useState<{ lat: number; lng: number } | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [favOnly, setFavOnly] = useState(false);
  const [favs, setFavs] = useState<Set<string>>(() => { try { return new Set<string>(JSON.parse(localStorage.getItem("gluhere:favs") ?? "[]")); } catch { return new Set<string>(); } });
  const toggleFav = (id: string) => setFavs(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); try { localStorage.setItem("gluhere:favs", JSON.stringify([...n])); } catch { /* ignorar */ } return n; });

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
      const hit = await placeById(placeId, uuid(), lang);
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
      sessionTok.current = uuid(); // la sesión termina al elegir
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
    setOrigin({ lat, lng });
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
      id: uuid(),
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

  // ---- Entradas unificadas para tarjetas, feed, carrusel y ficha ----
  const kmOf = (lat: number, lng: number) => (origin ? fmtKm(distKm(origin, { lat, lng }), lang) : undefined);
  const lvTxt = (l: SafetyLevel) => t(`level.${l}.label` as Key);
  const moreCand = (c: Candidate, hit: boolean) => (
    <div className="card-more">
      {hit && <GoogleBox r={{ id: "g-" + c.gid, name: c.name, city: "", address: c.address, lat: c.lat, lng: c.lng, cuisine: "", level: 0, sources: ["google"], notes: "" }} />}
      {!hit && c.reviews.length > 0 && <p className="testimony">{t("g.testimony")}</p>}
      {!hit && c.reviews.slice(0, 3).map((v, i) => (
        <blockquote key={i} className={"greview" + (v.caution ? " caution" : "")} style={{ marginInline: 0 }}>
          {v.caution && <b className="cautiontag"><Icon name="alert" size={12} />{t("g.cautionReview")}</b>}
          <p><Highlight text={v.text} /></p>
          <small>
            {v.rating != null && "★".repeat(Math.round(v.rating)) + " · "}
            {v.authorUri ? <a href={v.authorUri} target="_blank" rel="noreferrer">{v.author}</a> : v.author}
            {v.when && ` · ${v.when}`}
          </small>
        </blockquote>
      ))}
      <div className="row">
        <button className="chip" onClick={() => propose(c)}><Icon name="plus" size={14} />{t("g.propose")}</button>
        {c.mapsUri && <a href={c.mapsUri} target="_blank" rel="noreferrer">{t("g.open")}</a>}
      </div>
      {!hit && <Notice />}
      {!hit && <p className="src">{t("g.candNote")}</p>}
    </div>
  );
  const hitEntry = (h: SearchHit): Entry => {
    const pf = proposalFrom(h, lang);
    const c = { gid: "h" + h.gid, photo: h.photo, name: h.name, address: h.address, lat: h.lat, lng: h.lng, mapsUri: h.mapsUri, analyzed: 0, mentions: 0, cautions: 0, shop: false, reviews: [] } as unknown as Candidate;
    return { id: "h" + h.gid, kind: "h", name: h.name, sub: [pf.address, pf.city].filter(Boolean).join(", "), cls: "cand", level: 0, verified: false, due: false, photo: h.photo, thumbColor: LEVEL_COLOR[0], lat: h.lat, lng: h.lng, km: kmOf(h.lat, h.lng), levelText: lvTxt(0), mapsUri: h.mapsUri, more: moreCand(c, true) };
  };
  const candEntry = (c: Candidate): Entry => {
    const pf = proposalFrom(c, lang), d = describeCand(c);
    return { id: c.gid, kind: "c", name: c.name, sub: [pf.address, pf.city].filter(Boolean).join(", "), cls: "cand", level: d.level, verified: false, due: false, photo: c.photo, thumbColor: LEVEL_COLOR[0], lat: c.lat, lng: c.lng, km: kmOf(c.lat, c.lng), levelText: lvTxt(d.level), mapsUri: c.mapsUri,
      more: <><Tags d={d} lang={lang} extra={c.shop && <span className="gsig shop">{t("g.shop")}</span>} /><p className="gcount">{c.analyzed > 0 ? t("g.mentionsOf", { n: c.mentions, m: c.analyzed }) : t("g.returnedOnly")}</p>{c.possibleDuplicateOf && <p className="dupnote"><Icon name="alert" size={12} />{t("g.possibleDup", { name: c.possibleDuplicateOf })}</p>}{moreCand(c, false)}</> };
  };
  const localEntry = (r: Restaurant): Entry => {
    const d = describe(r, signals[r.id]);
    return { id: r.id, kind: "r", name: r.name, sub: [r.cuisine, r.city].filter(Boolean).join(" · "), cls: "lv" + r.level, level: r.level, verified: trustOf(r) === "verified", due: r.review?.status === "review_due" || r.review?.status === "expired", photo: photos[r.id] ?? undefined, thumbColor: LEVEL_COLOR[r.level], lat: r.lat, lng: r.lng, km: kmOf(r.lat, r.lng), levelText: lvTxt(r.level),
      more: (
        <div className="card-more">
          <Tags d={d} verification={r.verification} lang={lang} extra={signals[r.id] && signals[r.id].analyzed > 0 && <span className="gsig"><GIcon />{t("g.mentionsOf", { n: signals[r.id].mentions, m: signals[r.id].analyzed })}</span>} />
          {(r.review?.status === "review_due" || r.review?.status === "expired" || r.review?.expiringSoon) && <p style={{ margin: "8px 0 0" }}><ReviewPill r={r} lang={lang} /></p>}
          {r.notes && <p className="note">{r.notes}</p>}
          <p className="src">
            {t("card.source", { s: sourcesText(d.sources) })}
            {r.sourceUrl && <> · <a href={r.sourceUrl} target="_blank" rel="noreferrer">{t("card.proof")}</a></>}
          </p>
          <EvidenceView r={r} lang={lang} googleCaution={(signals[r.id]?.cautions ?? 0) > 0} />
          <Notice />
          {cloudEnabled && r.id.startsWith("cloud-") && (
            <p><button className="linkbtn" onClick={() => { if (!user) { setLoginMsg({ k: "report.needLogin" }); setLoginOpen(true); } else setReportFor(r); }}><Icon name="alert" size={13} /> {t("report.button")}</button></p>
          )}
          <GoogleBox r={r} />
        </div>
      ) };
  };
  const keep = (e: Entry) => !favOnly || favs.has(e.id);
  const hitEntries = (hits?.list ?? []).map(hitEntry).filter(keep);
  const candEntries = shownCands.map(candEntry).filter(keep);
  const localEntries = filtered.map(localEntry).filter(keep);
  const mapEntries = [...localEntries, ...candEntries];
  const allEntries = [...hitEntries, ...candEntries, ...localEntries];
  const detailEntry = detailOpen ? allEntries.find(e => e.id === selId) ?? [...hitEntries, ...candEntries, ...filtered.map(localEntry)].find(e => e.id === selId) : undefined;
  const openDetail = (id: string) => { setSelId(id); setDetailOpen(true); if (window.matchMedia("(min-width: 800px)").matches) setView("map"); };
  const onRail = (id: string) => { if (id === selId) setDetailOpen(true); else setSelId(id); };
  const heroNote = items.length === 0 && !(cands && cands.found.length) && !hits;

  return (
    <>
      {newVersion && (
        <div className="update-banner">
          {t("update.text")}
          <button onClick={() => { const u = new URL(location.href); u.searchParams.set("v", String(Date.now())); location.replace(u.toString()); }}>{t("update.btn")}</button>
        </div>
      )}
      <main className={"v-" + view + (detailEntry ? " has-detail" : "")}>
        <header className="topnav">
          <div className="seg2" role="group" aria-label={t("view.map")}>
            <button aria-pressed={view === "list"} onClick={() => { setView("list"); setDetailOpen(false); }}><span className="m-only">{t("view.list")}</span><span className="d-only">{t("nav.explore")}</span></button>
            <button aria-pressed={view === "map"} onClick={() => setView("map")}>{t("view.map")}</button>
          </div>
          <button className="fbtn top" aria-haspopup="dialog" aria-label={t("filters.title")} onClick={() => setFiltersOpen(true)}><Icon name="sliders" size={20} />{activeFilterN > 0 && <b>{activeFilterN}</b>}</button>
        </header>
        <section className="map">
          {useGoogleMap ? (
            <>
              <GMap items={filtered} origin={origin} cands={[...shownCands, ...(hits?.list ?? []).map(h => ({ gid: "h" + h.gid, photo: h.photo, name: h.name, address: h.address, lat: h.lat, lng: h.lng, mapsUri: h.mapsUri, analyzed: 0, mentions: 0, cautions: 0, shop: false, reviews: [] }))]} selId={selId} onSelect={pick} onPropose={propose} onPoi={poiClick} ctl={mapRef} onFail={() => setGmFailed(true)} />
              <div className="osm-credit">{t("map.osm")}</div>
            </>
          ) : (
          <MapContainer center={[41.3874, 2.1686]} zoom={13} style={{ height: "100%" }}>
              <TileLayer attribution='&copy; OpenStreetMap' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <GrabMap mapRef={mapRef} />
              <FlyTo r={selected} />
              {filtered.map(r => (
                <Marker key={r.id} position={[r.lat, r.lng]} icon={pillIcon(origin ? fmtKm(distKm(origin, r), lang) : "", r.level, trustOf(r) === "verified", r.id === selId)} eventHandlers={{ click: () => setSelId(r.id) }} />
              ))}
            </MapContainer>
          )}
          <div className="map-top"><button className={"float-btn" + (moved ? " alert" : "")} disabled={loading} onClick={searchHere}><Icon name="search" size={16} />{t("searchHere")}</button></div>
          <div className="rail" ref={railRef} role="group" aria-label={t("view.list")}>
            {mapEntries.map(e => <RailCard key={e.id} e={e} sel={e.id === selId} fav={favs.has(e.id)} onPick={() => onRail(e.id)} onFav={() => toggleFav(e.id)} />)}
          </div>
          <button className="locate" aria-label={t("nearMe")} title={t("nearMe")} disabled={loading} onClick={nearMe}><Icon name="locate" size={20} /></button>
        </section>
        <aside className="panel">
          <div className="gh-head">
            <div className="brand"><Logo size={30} /><span className="wordmark">Glu<b>Here</b></span></div>
            <form className="searchform" onSubmit={searchName}>
              <label className="searchbox">
                <Icon name="search" size={18} />
                <input type="search" placeholder={t("searchPlaceholder")} value={query} onChange={e => setQuery(e.target.value)} onBlur={() => setTimeout(() => setSugg([]), 150)} />
              </label>
              {sugg.length > 0 && (
                <ul className="suggest">
                  {sugg.map(sg => <li key={sg.id}><button type="button" onMouseDown={e => e.preventDefault()} onClick={() => pickSuggestion(sg)}><Icon name="pin" size={16} />{sg.text}</button></li>)}
                </ul>
              )}
            </form>
          </div>
          <div className="chips" role="group" aria-label={t("filters.title")}>
              {QUICK.map(q => <button key={q.k} aria-pressed={quick === q.k} onClick={() => applyQuick(q.k)}>{q.k === "verified" && <Icon name="shield" size={15} />}{t(q.label)}</button>)}
            </div>
          <div className="city-row scroll"><button className="city near" disabled={loading} onClick={nearMe}><Icon name="locate" size={15} />{t("nearMe")}</button>{CITIES.map(c => <button key={c.name.en} className="city" disabled={loading} onClick={() => goCity(c)}>{c.name[lang]}</button>)}</div>
          <div className="list" data-keepscroll>
            <div className="msgs">
              <p className="hint"><Icon name="alert" size={13} />{t("notice.confirm")} · <a href="./privacidad.html" target="_blank" rel="noreferrer">{t("privacy")}</a></p>
              <div className="list-head">
                <span className="status">{status.k === "status.start" ? "" : t(status.k, status.v)}</span>
                <button className="linkbtn" disabled={filtered.length === 0} onClick={copyList}>{t("copyList", { n: filtered.length })}</button>
              </div>
              {nameBusy && <p className="muted" style={{ padding: "8px 20px" }}>{t("g.searching")}</p>}
              {discovering && <p className="muted" style={{ padding: "8px 20px" }}>{t("g.discovering")}</p>}
              {discErr && <p className="muted" role="status" style={{ padding: "8px 20px" }}>{t(discErr)}</p>}
              {favOnly && allEntries.length === 0 && <div className="empty"><h2>{t("favs.empty")}</h2><p>{t("favs.hint")}</p></div>}
              {!favOnly && filtered.length === 0 && items.length > 0 && <p className="muted" style={{ padding: "12px 20px" }}>{t("list.noResults")}</p>}
              {googleEnabled && moreGoogle && !discovering && <p style={{ padding: "8px 20px" }}><button className="chip" onClick={searchMoreGoogle}><GIcon /> {t("g.more")}</button></p>}
            </div>
            {heroNote && (
              <div className="hero">
                <h2>{t("hero.title")}</h2>
                <p className="hero-text">{t("hero.text")}</p>
                <div className="hero-cta"><button className="btn big" disabled={loading} onClick={nearMe}><Icon name="locate" size={18} />{t("nearMe")}</button></div>
                <p className="hero-try">{t("hero.try")}</p>
                <div className="city-row">{CITIES.map(c => <button key={c.name.en} className="city" disabled={loading} onClick={() => goCity(c)}>{c.name[lang]}</button>)}</div>
                <p className="honest">{t("hero.honest")}</p>
              </div>
            )}
            {hitEntries.length > 0 && <h3 className="section-title"><GIcon /> {t("g.searchTitle", { q: hits?.q ?? "" })}</h3>}
            {hits && hits.list.length === 0 && <p className="muted" style={{ padding: "4px 20px" }}>{t("g.noHits")}</p>}
            {hitEntries.map(e => <PlaceCard key={e.id} e={e} sel={e.id === selId} fav={favs.has(e.id)} onOpen={() => openDetail(e.id)} onFav={() => toggleFav(e.id)} />)}
            {candEntries.length > 0 && <h3 className="section-title"><GIcon /> {t("g.candTitle")} · {candEntries.length}</h3>}
            {candEntries.map(e => <PlaceCard key={e.id} e={e} sel={e.id === selId} fav={favs.has(e.id)} onOpen={() => openDetail(e.id)} onFav={() => toggleFav(e.id)} />)}
            {localEntries.length > 0 && <h3 className="section-title">GluHere · {localEntries.length}</h3>}
            {localEntries.map(e => <PlaceCard key={e.id} e={e} sel={e.id === selId} fav={favs.has(e.id)} onOpen={() => openDetail(e.id)} onFav={() => toggleFav(e.id)} />)}
            <div className="build">v{__BUILD__}</div>
          </div>
        </aside>
        <div className={"explore" + (allEntries.length ? "" : " empty")} data-keepscroll>
          <section className="cover">
            <div className="cover-in">
              <div className="brand"><Logo size={30} /><span className="wordmark">Glu<b>Here</b></span></div>
              <h1>{t("hero.title")}</h1>
              <p className="cover-sub">{t("hero.text")}</p>
              <form className="searchform" onSubmit={searchName}>
              <label className="searchbox">
                <Icon name="search" size={18} />
                <input type="search" placeholder={t("searchPlaceholder")} value={query} onChange={e => setQuery(e.target.value)} onBlur={() => setTimeout(() => setSugg([]), 150)} />
              </label>
              {sugg.length > 0 && (
                <ul className="suggest">
                  {sugg.map(sg => <li key={sg.id}><button type="button" onMouseDown={e => e.preventDefault()} onClick={() => pickSuggestion(sg)}><Icon name="pin" size={16} />{sg.text}</button></li>)}
                </ul>
              )}
            </form>
              <div className="chips" role="group" aria-label={t("filters.title")}>
              {QUICK.map(q => <button key={q.k} aria-pressed={quick === q.k} onClick={() => applyQuick(q.k)}>{q.k === "verified" && <Icon name="shield" size={15} />}{t(q.label)}</button>)}
            </div>
              <div className="cover-start">
                <button className="btn big" disabled={loading} onClick={nearMe}><Icon name="locate" size={18} />{t("nearMe")}</button>
                <div className="city-row">{CITIES.map(c => <button key={c.name.en} className="city" disabled={loading} onClick={() => goCity(c)}>{c.name[lang]}</button>)}</div>
              </div>
              <div className="msgs">
              <p className="hint"><Icon name="alert" size={13} />{t("notice.confirm")} · <a href="./privacidad.html" target="_blank" rel="noreferrer">{t("privacy")}</a></p>
              <div className="list-head">
                <span className="status">{status.k === "status.start" ? "" : t(status.k, status.v)}</span>
                <button className="linkbtn" disabled={filtered.length === 0} onClick={copyList}>{t("copyList", { n: filtered.length })}</button>
              </div>
              {nameBusy && <p className="muted" style={{ padding: "8px 20px" }}>{t("g.searching")}</p>}
              {discovering && <p className="muted" style={{ padding: "8px 20px" }}>{t("g.discovering")}</p>}
              {discErr && <p className="muted" role="status" style={{ padding: "8px 20px" }}>{t(discErr)}</p>}
              {favOnly && allEntries.length === 0 && <div className="empty"><h2>{t("favs.empty")}</h2><p>{t("favs.hint")}</p></div>}
              {!favOnly && filtered.length === 0 && items.length > 0 && <p className="muted" style={{ padding: "12px 20px" }}>{t("list.noResults")}</p>}
              {googleEnabled && moreGoogle && !discovering && <p style={{ padding: "8px 20px" }}><button className="chip" onClick={searchMoreGoogle}><GIcon /> {t("g.more")}</button></p>}
            </div>
            </div>
            <div className="cover-art" aria-hidden="true">{(() => { const f = allEntries[0]; return f && f.photo ? <div className="cover-arch"><Thumb photo={f.photo} name={f.name} width={900} cls="big" /></div> : <div className="cover-arch"><img src={`${import.meta.env.BASE_URL}img/hero.jpg`} alt="" decoding="async" /><span className="ph-cap">{t("photo.ill")}</span></div>; })()}</div>
          </section>
          <div className="feed">
            {allEntries.map((e, i) => <Slide key={e.id} e={e} i={i} fav={favs.has(e.id)} onOpen={() => openDetail(e.id)} onFav={() => toggleFav(e.id)} />)}
          </div>
        </div>
        {detailEntry && <Detail e={detailEntry} fav={favs.has(detailEntry.id)} onBack={() => setDetailOpen(false)} onFav={() => toggleFav(detailEntry.id)} />}
      </main>
      <nav className={"dock" + (detailEntry ? " hide-m" : "")} aria-label={t("app.subtitle")}>
        <button aria-current={!favOnly ? "page" : undefined} onClick={() => { setFavOnly(false); setDetailOpen(false); }}><Icon name="locate" size={22} /><span>{t("nav.explore")}</span></button>
        <button aria-current={favOnly ? "page" : undefined} onClick={() => { setFavOnly(true); setDetailOpen(false); setView("list"); }}><Icon name="heart" size={22} /><span>{t("nav.favs")}{favs.size > 0 ? ` · ${favs.size}` : ""}</span></button>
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
