import { useState } from "react";
import { Icon } from "./Icons";
import { t, type Key, type Lang } from "./i18n";
import { submitReport, ReportFailed } from "./cloud";
import { REPORT_LIMITS, REPORT_REASONS, validateReport, type ReportReason } from "./reports";
import { FEATURE_KEYS, type EvidenceRecord } from "./verification";
import type { Restaurant } from "./types";

const day = (s: string, lang: Lang) => { const d = new Date(`${s.slice(0, 10)}T00:00:00Z`); return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString(lang, { timeZone: "UTC" }); };

/** Estado de la revisión: pendiente / verificado / pendiente de revisión / caducado. Una verificación caducada NO se presenta como vigente. */
export function ReviewPill({ r, lang }: { r: Restaurant; lang: Lang }) {
  const s = r.review;
  if (!s) return null;
  if (s.status === "pending" && !r.expired && !r.inReview) return null;
  const date = s.checkedAt ? day(s.checkedAt, lang) : "";
  const until = s.expiresAt ? day(s.expiresAt, lang) : "";
  return (
    <span className={"review " + s.status}>
      {t(`review.${s.status}` as Key, { date, until })}
      {s.status === "verified" && s.expiringSoon && <em> · {t("review.expiring", { days: s.daysLeft ?? 0 })}</em>}
    </span>
  );
}

function Features({ rec }: { rec: EvidenceRecord }) {
  return (
    <ul className="features">
      {FEATURE_KEYS.map(k => (
        <li key={k} className={"f-" + rec.features[k]}>
          <span>{t(`ev.feature.${k}` as Key)}</span><b>{t(`ev.${rec.features[k]}` as Key)}</b>
        </li>
      ))}
    </ul>
  );
}

function Record({ rec, lang }: { rec: EvidenceRecord; lang: Lang }) {
  return (
    <div className="evrec">
      <p className="evhead">{t(`ev.source.${rec.source}` as Key)} · {day(rec.checkedAt, lang)}
        {rec.url && <> · <a href={rec.url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{t("ev.link")}</a></>}
      </p>
      <Features rec={rec} />
      {rec.observations && <p className="evobs"><b>{t("ev.observations")}:</b> {rec.observations}</p>}
    </div>
  );
}

/** Evidencia: lo que DECLARA el local (sin comprobar) separado de lo que COMPRUEBA SafeBite. Nunca es una garantía. */
export function EvidenceView({ r, lang, googleCaution }: { r: Restaurant; lang: Lang; googleCaution: boolean }) {
  const all = [...(r.evidence ?? [])].sort((a, b) => b.checkedAt.localeCompare(a.checkedAt));
  const declared = all.filter(e => e.basis === "venue_declared");
  const checked = all.filter(e => e.basis === "safebite_checked");
  const status = r.review?.status;
  const current = status === "verified"; // pendiente de revisión o caducada: se muestra como historial
  return (
    <div className="evidence">
      {(r.review || r.expired || r.inReview) && <p><ReviewPill r={r} lang={lang} /></p>}
      {checked[0] && (
        <section className={"evbox checked" + (current ? "" : " old")}>
          <h4><Icon name="shield" size={14} />{t("ev.checked.title")}{!current && <em> · {t("ev.old")}</em>}</h4>
          <Record rec={checked[0]} lang={lang} />
        </section>
      )}
      {declared[0] && (
        <section className="evbox declared">
          <h4><Icon name="info" size={14} />{t("ev.declared.title")}</h4>
          <Record rec={declared[0]} lang={lang} />
        </section>
      )}
      {current && googleCaution && <p className="signalnote"><Icon name="alert" size={13} />{t("ev.signalOnVerified")}</p>}
      {all.length > 1 && (
        <details className="evhist" onClick={e => e.stopPropagation()}>
          <summary>{t("ev.history", { n: all.length })}</summary>
          {all.slice(checked[0] && declared[0] ? 0 : 0).map((e, i) => (
            <div key={e.id ?? i} className="evrec small"><b>{t(e.basis === "safebite_checked" ? "ev.checked.title" : "ev.declared.title")}</b> · {day(e.checkedAt, lang)}</div>
          ))}
        </details>
      )}
      {(all.length > 0 || r.review) && <p className="evnote"><Icon name="alert" size={13} />{t("ev.noGuarantee")}</p>}
    </div>
  );
}

/** Diálogo para informar de un problema. Solo con cuenta. No pide datos médicos ni personales y no permite enlaces. */
export function ReportDialog({ r, onClose, dialogRef }: { r: Restaurant; onClose: () => void; dialogRef: (el: HTMLDialogElement | null) => void }) {
  const [reason, setReason] = useState<ReportReason>("wrong_info");
  const [details, setDetails] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | Key>("idle");
  const errs = validateReport({ reason, details });
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (errs.length) { setState(errs.includes("details_link") ? "report.err.link" : "report.err.invalid"); return; }
    setState("sending");
    try { await submitReport(r.id, reason, details); setState("done"); }
    catch (x) { setState(`report.err.${x instanceof ReportFailed ? x.code : "invalid"}` as Key); }
  }
  return (
    <dialog ref={dialogRef} onClose={onClose}>
      <form onSubmit={send}>
        <h3 style={{ margin: 0 }}>{t("report.title")}</h3>
        <p className="muted" style={{ margin: 0 }}><b>{r.name}</b></p>
        {state === "done" ? (
          <>
            <p>{t("report.thanks")}</p>
            <div className="row"><button type="button" className="primary" onClick={onClose}>{t("close")}</button></div>
          </>
        ) : (
          <>
            <label className="lbl">{t("report.reason")}
              <select name="reason" value={reason} onChange={e => setReason(e.target.value as ReportReason)}>
                {REPORT_REASONS.map(k => <option key={k} value={k}>{t(`report.reason.${k}` as Key)}</option>)}
              </select>
            </label>
            <textarea name="details" rows={4} maxLength={REPORT_LIMITS.maxDetails} value={details} onChange={e => setDetails(e.target.value)} placeholder={t("report.details")} />
            <p className="muted" style={{ margin: 0 }}>{t("report.hint")} ({details.length}/{REPORT_LIMITS.maxDetails})</p>
            {state !== "idle" && state !== "sending" && <p className="formerr" role="alert">{t(state)}</p>}
            <div className="row">
              <button type="button" className="secondary" onClick={onClose}>{t("close")}</button>
              <button className="primary" disabled={state === "sending"}>{t(state === "sending" ? "report.sending" : "report.send")}</button>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}
