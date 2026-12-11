import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icons";
import { resolvePhoto, type Photo } from "./google";
import { t } from "./i18n";
import type { SafetyLevel } from "./types";

/** Sello GluHere: disco con un mordisco y una marca de verificación. */
export function Seal({ size = 18 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className="seal" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs><mask id={id}><rect width="32" height="32" fill="#fff" /><circle cx="26" cy="6" r="6.5" fill="#000" /></mask></defs>
      <circle cx="16" cy="16" r="15" fill="currentColor" mask={`url(#${id})`} />
      <path d="m9.5 17 4.5 4.5 8.5-9.5" fill="none" stroke="var(--seal-check, #fff)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Todo lo que necesitan las tarjetas, el carrusel, la lista y la ficha de un sitio (local, candidato de Google o resultado de búsqueda). */
export interface Entry {
  id: string; kind: "r" | "c" | "h"; name: string; sub: string; cls: string; level: SafetyLevel; verified: boolean; due: boolean;
  photo?: Photo; thumbColor: string; lat: number; lng: number; km?: string; levelText: string; more: ReactNode; mapsUri?: string;
}

export const dirUrl = (e: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${e.lat},${e.lng}`;

export function SafeLine({ e, size = 17 }: { e: Entry; size?: number }) {
  const cls = e.verified ? "ok" : e.due ? "warn" : "none";
  return (
    <p className="safe">
      <span className={cls}>{e.verified ? <Seal size={size} /> : e.due ? <Icon name="alert" size={size - 2} /> : <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>}<b>{t(e.verified ? "safe.verified" : e.due ? "safe.due" : "safe.unverified")}</b></span>
      <i>·</i><span>{e.levelText}</span>
    </p>
  );
}

export function FavBtn({ on, name, onToggle, cls = "" }: { on: boolean; name: string; onToggle: () => void; cls?: string }) {
  return (
    <button className={"favbtn " + cls} aria-pressed={on} aria-label={`${t(on ? "fav.remove" : "fav.add")}: ${name}`} onClick={ev => { ev.stopPropagation(); onToggle(); }}>
      <Icon name="heart" size={22} />
    </button>
  );
}

export function Kicker({ e }: { e: Entry }) {
  return <p className="k">{[e.sub, e.km ? t("dist.km", { km: e.km }) : ""].filter(Boolean).join(" · ")}</p>;
}

/** Tarjeta de la lista del panel (escritorio). */
export function PlaceCard({ e, sel, fav, onOpen, onFav }: { e: Entry; sel: boolean; fav: boolean; onOpen: () => void; onFav: () => void }) {
  return (
    <article data-key={e.id} className={`card ${e.cls}${sel ? " sel" : ""}`} onClick={onOpen}>
      <div className="card-main">
        <Thumb photo={e.photo} name={e.name} color={e.thumbColor} />
        <div className="card-body"><Kicker e={e} /><h3><button className="plain" onClick={ev => { ev.stopPropagation(); onOpen(); }}>{e.name}</button></h3><SafeLine e={e} /></div>
      </div>
      <FavBtn on={fav} name={e.name} onToggle={onFav} cls="card-fav" />
    </article>
  );
}

/** Pantalla completa del feed (móvil, vista Lista): un sitio por pantalla. */
export function Slide({ e, i, fav, onOpen, onFav }: { e: Entry; i: number; fav: boolean; onOpen: () => void; onFav: () => void }) {
  return (
    <article data-key={"s" + e.id} className={`slide ${e.cls}`}>
      <div className="slide-in">
        <button className="arch" onClick={onOpen} aria-label={e.name}><Thumb photo={e.photo} name={e.name} color={e.thumbColor} width={520} cls="big" /></button>
        <div className="slide-tx">
          <p className="k"><span>{String(i + 1).padStart(2, "0")}</span>{[e.sub, e.km ? t("dist.km", { km: e.km }) : ""].filter(Boolean).join(" · ")}</p>
          <h2><button className="plain" onClick={onOpen}>{e.name}</button></h2>
          <SafeLine e={e} size={18} />
          <div className="slide-act"><button className="go" onClick={onOpen}>{t("detail.open")}<Icon name="chevron" size={18} /></button><FavBtn on={fav} name={e.name} onToggle={onFav} /></div>
        </div>
      </div>
    </article>
  );
}

/** Tarjeta compacta del carrusel inferior (móvil). Un toque la selecciona; otro la abre. */
export function RailCard({ e, sel, fav, onPick, onFav }: { e: Entry; sel: boolean; fav: boolean; onPick: () => void; onFav: () => void }) {
  return (
    <article data-rk={e.id} className={`rcard ${e.cls}${sel ? " on" : ""}`} onClick={onPick}>
      <Thumb photo={e.photo} name={e.name} color={e.thumbColor} />
      <div className="rbody"><Kicker e={e} /><h3>{e.name}</h3><SafeLine e={e} size={16} /></div>
      <FavBtn on={fav} name={e.name} onToggle={onFav} cls="rail-fav" />
    </article>
  );
}

/** Ficha del sitio: bloque de color con foto en arco + «papel» con estado, nivel, distancia y toda la información de seguridad. */
export function Detail({ e, fav, onBack, onFav }: { e: Entry; fav: boolean; onBack: () => void; onFav: () => void }) {
  const stat = (label: string, val: ReactNode) => <div><span>{label}</span><b>{val}</b></div>;
  const st = e.verified ? t("safe.verified") : e.due ? t("safe.due") : t("safe.unverified");
  return (
    <div className={`detail ${e.cls}`} role="region" aria-label={e.name}>
      <div className="detail-scroll">
        <div className="d-top"><button className="round" onClick={onBack} aria-label={t("back")}><Icon name="chevron" size={22} /></button><FavBtn on={fav} name={e.name} onToggle={onFav} cls="round" /></div>
        <div className="d-head">
          <div className="d-arch"><Thumb photo={e.photo} name={e.name} color={e.thumbColor} width={700} cls="big" /></div>
          <div className="d-tx"><p className="k">{e.sub}</p><h1>{e.name}</h1><SafeLine e={e} size={20} /></div>
        </div>
        <div className="d-paper">
          <div className="d-stats">
            {stat(t("stat.status"), <span className={e.verified ? "ok" : e.due ? "warn" : ""}>{st}</span>)}
            {stat(t("stat.level"), <>L{e.level} <span className="ticks" aria-hidden="true">{[1, 2, 3].map(n => <i key={n} className={n <= e.level ? "on" : ""} />)}</span></>)}
            {stat(t("stat.dist"), e.km ? t("dist.km", { km: e.km }) : "—")}
          </div>
          <p className="d-level">{e.levelText}</p>
          {e.more}
        </div>
      </div>
      <div className="d-bar"><a className="btn d-dir" href={dirUrl(e)} target="_blank" rel="noreferrer"><Icon name="locate" size={18} />{t("detail.directions")}</a>{e.mapsUri && <a className="btn ghost sq" href={e.mapsUri} target="_blank" rel="noreferrer" aria-label={t("g.open")}><Icon name="external" size={20} /></a>}</div>
    </div>
  );
}

export function Thumb({ photo, name, color, width = 260, cls = "" }: { photo?: Photo; name: string; color?: string; width?: number; cls?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!photo || !box.current) return;
    let dead = false;
    const go = () => { void resolvePhoto(photo.name, width).then(u => { if (!dead) setSrc(u); }); };
    if (typeof IntersectionObserver === "undefined") { go(); return () => { dead = true; }; }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "120px" });
    io.observe(box.current);
    return () => { dead = true; io.disconnect(); };
  }, [photo]);
  if (photo && src) {
    return (
      <div className={"thumbwrap " + cls}>
        <img className="thumb" src={src} loading="lazy" alt="" />
        {photo.author && <small title={photo.author}>© {photo.author}</small>}
      </div>
    );
  }
  return (
    <div className={"thumbwrap " + cls} ref={box}>
      <div className="thumb ph" style={{ background: `color-mix(in srgb, ${color ?? "#ffa24c"} 28%, white)` }}>{name.trim().charAt(0).toUpperCase()}</div>
    </div>
  );
}

