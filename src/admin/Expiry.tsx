import { useMemo, useState } from "react";
import { adminAct, adminSaveSettings, adminUpdate } from "../cloud";
import { reviewQueues, type ReviewRow } from "./logic";
import { ReasonAction, type Ctx } from "./ui";
import { dayStr } from "./labels";

export default function Expiry({ c }: { c: Ctx }) {
  const [days, setDays] = useState(c.settings.reviewDays);
  const [warn, setWarn] = useState(c.settings.warnDays);
  const q = useMemo(() => reviewQueues(c.places, c.evidence, c.now, { reviewDays: c.settings.reviewDays, warnDays: c.settings.warnDays }), [c.places, c.evidence, c.now, c.settings]);
  const row = (x: ReviewRow, kind: "expired" | "due") => (
    <div className="card admin-card" key={x.place.id} data-place={x.place.id}>
      <h3>{x.place.name}</h3>
      <div className="muted">
        Última comprobación: {dayStr(x.state.checkedAt)} · {kind === "expired" ? `caducó el ${dayStr(x.state.expiresAt)}` : x.place.needs_review ? "revisión pedida por un moderador" : `caduca el ${dayStr(x.state.expiresAt)} (${x.state.daysLeft} días)`}
      </div>
      <div className="admin-actions">
        <button className="chip on" onClick={() => c.goEvidence(x.place.id)}>Nueva comprobación…</button>
        {x.place.verified && <ReasonAction label="Quitar verificación" onDo={r => c.act(() => adminAct({ action: "unverify", reason: r, placeId: x.place.id, placeName: x.place.name }, () => adminUpdate(x.place.id, { verified: false })))} />}
      </div>
    </div>
  );
  return (
    <>
      <p className="muted">Una verificación caducada se conserva en el historial, pero <b>no se presenta como vigente</b> en la web pública. Una mención en Google nunca la revoca: solo lo hace un moderador.</p>
      <h4>Caducadas ({q.expired.length})</h4>
      {q.expired.length === 0 && <p className="muted">Ninguna.</p>}
      <div className="admin-list">{q.expired.map(x => row(x, "expired"))}</div>
      <h4>Pendientes de nueva revisión ({q.due.length})</h4>
      {q.due.length === 0 && <p className="muted">Ninguna.</p>}
      <div className="admin-list">{q.due.map(x => row(x, "due"))}</div>
      <h4>Sin verificar ({q.pending.length})</h4>
      <p className="muted">Locales aprobados que SafeBite aún no ha comprobado: se muestran como «pendiente de verificación».</p>
      <h4>Periodo de revisión</h4>
      <div className="row2">
        <label className="lbl">Días hasta que caduca
          <input type="number" min={30} max={730} value={days} onChange={e => setDays(Number(e.target.value))} />
        </label>
        <label className="lbl">Aviso previo (días)
          <input type="number" min={0} max={180} value={warn} onChange={e => setWarn(Number(e.target.value))} />
        </label>
      </div>
      <div className="admin-actions">
        <ReasonAction label="Guardar periodo" disabled={c.mig002 || (days === c.settings.reviewDays && warn === c.settings.warnDays)}
          onDo={r => c.act(() => adminAct({ action: "set_settings", reason: r, detail: { from: c.settings, to: { reviewDays: days, warnDays: warn } } }, () => adminSaveSettings({ reviewDays: days, warnDays: warn })))} />
      </div>
    </>
  );
}
