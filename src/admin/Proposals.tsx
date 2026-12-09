import { useMemo, useState } from "react";
import { adminDelete, adminUpdate, adminAct, type AdminPlace } from "../cloud";
import { verificationOf } from "../classification";
import { duplicatePairs, reviewOf } from "./logic";
import { ReasonAction, type Ctx } from "./ui";
import { LEVELS, dayStr } from "./labels";

type Status = AdminPlace["status"];

export default function Proposals({ c }: { c: Ctx }) {
  const [status, setStatus] = useState<Status>("pending");
  const [levels, setLevels] = useState<Record<string, number>>({});
  const dups = useMemo(() => duplicatePairs(c.places), [c.places]);
  const rows = c.places.filter(p => p.status === status);
  const dupOf = (id: string) => dups.filter(d => d.a.id === id || d.b.id === id);
  const opts = { reviewDays: c.settings.reviewDays, warnDays: c.settings.warnDays };
  const run = (p: AdminPlace, action: Parameters<typeof adminAct>[0]["action"], reason: string, op: () => Promise<unknown>, detail?: Record<string, unknown>) =>
    c.act(() => adminAct({ action, reason, placeId: p.id, placeName: p.name, detail }, op));

  return (
    <>
      <div className="admin-tabs sub">
        {(["pending", "approved", "rejected"] as Status[]).map(s => (
          <button key={s} className={"chip" + (status === s ? " on" : "")} onClick={() => setStatus(s)}>
            {{ pending: "Pendientes", approved: "Aprobados", rejected: "Rechazados" }[s]} ({c.places.filter(p => p.status === s).length})
          </button>
        ))}
      </div>
      {rows.length === 0 && <p className="muted">No hay nada aquí.</p>}
      <div className="admin-list">
        {rows.map(p => {
          const rv = reviewOf(p, c.evidence, c.now, opts);
          const ds = dupOf(p.id);
          return (
            <div className="card admin-card" key={p.id} data-place={p.id}>
              <h3>{p.name}</h3>
              <div className="muted">{[p.cuisine, p.address, p.city].filter(Boolean).join(" · ")}</div>
              <div className="muted">
                <a href={`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`} target="_blank" rel="noreferrer">Ver ubicación ↗</a>
                {p.source_url && <> · <a href={p.source_url} target="_blank" rel="noreferrer">Prueba ↗</a></>}
                {" · "}{dayStr(p.created_at)}{p.google_place_id && " · con Google place_id"}
              </div>
              {p.notes && <p className="gp-quote">{p.notes}</p>}
              <p className="muted">
                Verificación: <b>{{ pending: "pendiente", verified: "vigente", review_due: "pendiente de nueva revisión (no vigente)", expired: "caducada" }[rv.state.status]}</b>
                {rv.state.checkedAt && <> · última comprobación {dayStr(rv.state.checkedAt)}</>}
                {p.verified && !verificationOf(p) && !rv.last && <span style={{ color: "#a52714" }}> · marcado verificado sin evidencia: no se muestra como verificado</span>}
              </p>
              {ds.length > 0 && <p className="dupwarn">⚠ Posible duplicado de: {ds.map(d => (d.a.id === p.id ? d.b : d.a).name).join(", ")} (ver pestaña Duplicados)</p>}
              <label className="muted">Nivel declarado:{" "}
                <select value={levels[p.id] ?? p.level} onChange={e => setLevels({ ...levels, [p.id]: Number(e.target.value) })}>
                  {[0, 1, 2, 3].map(l => <option key={l} value={l}>{LEVELS[l]}</option>)}
                </select>
              </label>
              <div className="admin-actions">
                {levels[p.id] != null && levels[p.id] !== p.level && (
                  <ReasonAction label="Guardar nivel" onDo={r => run(p, "set_level", r, () => adminUpdate(p.id, { level: levels[p.id] }), { from: p.level, to: levels[p.id] })} />
                )}
                {p.status !== "approved" && <ReasonAction label="Aprobar (sin verificar)" on onDo={r => run(p, "approve", r, () => adminUpdate(p.id, { status: "approved" }))} />}
                <button className="chip" onClick={() => c.goEvidence(p.id)}>Registrar evidencia / verificar…</button>
                {p.verified && <ReasonAction label="Quitar verificación" onDo={r => run(p, "unverify", r, () => adminUpdate(p.id, { verified: false }))} />}
                {p.status === "approved" && !p.needs_review && <ReasonAction label="Pedir nueva revisión" onDo={r => run(p, "request_review", r, () => adminUpdate(p.id, { needs_review: true }))} />}
                {p.needs_review && <ReasonAction label="Quitar marca de revisión" onDo={r => run(p, "clear_review", r, () => adminUpdate(p.id, { needs_review: false }))} />}
                {p.status !== "rejected" && <ReasonAction label="Rechazar" onDo={r => run(p, "reject", r, () => adminUpdate(p.id, { status: "rejected", verified: false }))} />}
                <ReasonAction label="Borrar" onDo={r => run(p, "delete", r, () => adminDelete(p.id))} />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
