import { useState } from "react";
import { adminAct, adminResolveReport, adminUpdate, type AdminReport } from "../cloud";
import { SUGGEST_REVIEW, openReports } from "./logic";
import { ReasonAction, type Ctx } from "./ui";
import { REASON_LABEL, dayStr } from "./labels";

export default function Incidents({ c }: { c: Ctx }) {
  const [alsoReview, setAlsoReview] = useState<Record<string, boolean>>({});
  const open = openReports(c.reports);
  const closed = c.reports.filter(r => r.status === "dismissed" || r.status === "accepted").slice(0, 15);
  const resolve = (r: AdminReport, status: AdminReport["status"], reason: string) =>
    c.act(() => adminAct(
      { action: status === "accepted" ? "report_accept" : status === "dismissed" ? "report_dismiss" : "report_reviewing", reason, placeId: r.place_id, placeName: r.places?.name, reportId: r.id, detail: { reportReason: r.reason } },
      async () => {
        await adminResolveReport(r.id, status, reason);
        // Un aviso nunca cambia el nivel ni la verificación: como mucho, el moderador pide una nueva revisión del local.
        if (status === "accepted" && (alsoReview[r.id] ?? SUGGEST_REVIEW.has(r.reason))) await adminUpdate(r.place_id, { needs_review: true });
      },
    ));
  return (
    <>
      <p className="muted">Los avisos son privados. Por sí solos <b>no cambian</b> el nivel ni la verificación: tú decides, y queda en el historial.</p>
      {c.mig002 && <p className="muted" style={{ color: "#a52714" }}>Falta aplicar la migración 002: no hay cola de avisos.</p>}
      {open.length === 0 && !c.mig002 && <p className="muted">No hay avisos pendientes.</p>}
      <div className="admin-list">
        {open.map(r => (
          <div className="card admin-card" key={r.id} data-report={r.id}>
            <h3>{r.places?.name ?? "(local borrado)"} <small className="muted">{r.places?.city}</small></h3>
            <div className="muted"><b>{REASON_LABEL[r.reason]}</b> · {dayStr(r.created_at)} · {r.status === "reviewing" ? "en revisión" : "abierto"}</div>
            {r.details && <p className="gp-quote">{r.details}</p>}
            <label className="muted"><input type="checkbox" checked={alsoReview[r.id] ?? SUGGEST_REVIEW.has(r.reason)} onChange={e => setAlsoReview({ ...alsoReview, [r.id]: e.target.checked })} /> Al aceptar, pedir nueva revisión del local</label>
            <div className="admin-actions">
              {r.status === "open" && <ReasonAction label="Marcar en revisión" onDo={x => resolve(r, "reviewing", x)} />}
              <ReasonAction label="Aceptar aviso" on onDo={x => resolve(r, "accepted", x)} />
              <ReasonAction label="Descartar" onDo={x => resolve(r, "dismissed", x)} />
            </div>
          </div>
        ))}
      </div>
      {closed.length > 0 && (
        <details><summary>Resueltos recientemente ({closed.length})</summary>
          {closed.map(r => <p key={r.id} className="muted histrow">{dayStr(r.resolved_at)} · {r.places?.name ?? "(borrado)"} · {REASON_LABEL[r.reason]} · <b>{r.status === "accepted" ? "aceptado" : "descartado"}</b>{r.resolution_note && ` · ${r.resolution_note}`}</p>)}
        </details>
      )}
    </>
  );
}
