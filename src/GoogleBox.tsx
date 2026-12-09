import { useState } from "react";
import { fetchGoogleInfo, googleEnabled, type GoogleInfo } from "./google";
import { analyzeReview, GLUTEN_RE, summarizeReviews } from "./classification";
import { Icon } from "./Icons";
import { t, useLang } from "./i18n";
import type { Restaurant } from "./types";

type State = { s: "idle" } | { s: "loading" } | { s: "notfound" } | { s: "error"; detail: string } | { s: "ok"; info: GoogleInfo };

export function Highlight({ text }: { text: string }) {
  // split con grupo de captura: los trozos en posición impar son las palabras de gluten
  const parts = text.split(new RegExp(GLUTEN_RE.source, "gi"));
  return <>{parts.map((p, i) => (i % 2 === 1 ? <mark key={i}>{p}</mark> : p))}</>;
}

export const GIcon = () => (
  <svg width="14" height="14" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
);

export default function GoogleBox({ r }: { r: Restaurant }) {
  const lang = useLang();
  const [st, setSt] = useState<State>({ s: "idle" });
  if (!googleEnabled) return null;

  async function load() {
    setSt({ s: "loading" });
    try {
      const info = await fetchGoogleInfo(r, lang);
      setSt(info ? { s: "ok", info } : { s: "notfound" });
    } catch (e) {
      setSt({ s: "error", detail: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <div className="gbox" onClick={e => e.stopPropagation()}>
      {st.s === "idle" && <button className="chip" onClick={load}>{t("g.button")}</button>}
      {st.s === "loading" && <p className="muted">{t("g.loading")}</p>}
      {st.s === "notfound" && <p className="muted">{t("g.notfound")}</p>}
      {st.s === "error" && <p className="muted">{t("g.error", { detail: st.detail })}</p>}
      {st.s === "ok" && (() => {
        const { info } = st;
        const ev = summarizeReviews(info.reviews);
        return (
          <div>
            <p className="gtitle">
              <GIcon /> {t("g.attrib")}
              {info.rating != null && <> · ★ {info.rating}{info.ratingCount != null && ` (${info.ratingCount})`}</>}
              {" · "}<a href="#hide" onClick={e => { e.preventDefault(); setSt({ s: "idle" }); }}>{t("g.hide")}</a>
            </p>
            {info.summary && (
              <div className="gsummary">
                <b>{t("g.summary")}</b>
                <p><Highlight text={info.summary.text} /></p>
                {info.summary.disclosure && <small>{info.summary.disclosure}</small>}
              </div>
            )}
            {info.reviews.length === 0
              ? <p className="muted">{t("g.noreviews")}</p>
              : <p className="gcount">{ev.mentions > 0 ? t("g.mentionsOf", { n: ev.mentions, m: ev.analyzed }) : t("g.nomentions", { m: ev.analyzed })}
                {ev.cautions > 0 && <span className="gsig warn"><Icon name="alert" size={12} />{t("g.cautionTag")}</span>}</p>}
            {info.reviews.length > 0 && <p className="testimony">{t("g.testimony")}</p>}
            {info.reviews.map((v, i) => {
              const flagged = analyzeReview(v.text).caution.length > 0;
              return (
              <blockquote key={i} className={"greview" + (flagged ? " caution" : "")}>
                {flagged && <b className="cautiontag"><Icon name="alert" size={12} />{t("g.cautionReview")}</b>}
                <p><Highlight text={v.text} /></p>
                <small>
                  {v.rating != null && "★".repeat(Math.round(v.rating)) + " · "}
                  {v.authorUri ? <a href={v.authorUri} target="_blank" rel="noreferrer">{v.author}</a> : v.author}
                  {v.when && ` · ${v.when}`}
                </small>
              </blockquote>
              );
            })}
            {info.reviews.length > 0 && <small className="muted">{t("g.sorted")}</small>}
            {info.mapsUri && <p><a href={info.mapsUri} target="_blank" rel="noreferrer">{t("g.open")} ↗</a></p>}
          </div>
        );
      })()}
    </div>
  );
}
