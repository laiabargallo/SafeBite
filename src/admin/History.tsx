import type { Ctx } from "./ui";
import { ACTION_LABEL } from "./labels";

export default function History({ c }: { c: Ctx }) {
  return (
    <>
      <p className="muted">Cada decisión guarda fecha, motivo y el identificador de quien la tomó. El registro solo se puede añadir, no editar ni borrar.</p>
      {c.mig002 && <p className="muted" style={{ color: "#a52714" }}>Falta aplicar la migración 002: no hay registro.</p>}
      {c.log.length === 0 && !c.mig002 && <p className="muted">Todavía no hay decisiones registradas.</p>}
      <div className="admin-list">
        {c.log.map(l => (
          <div className="card admin-card logrow" key={l.id}>
            <div><b>{ACTION_LABEL[l.action] ?? l.action}</b> · {l.place_name || "—"}</div>
            <div className="muted">{new Date(l.created_at).toLocaleString("es")} · admin {l.admin_id.slice(0, 8)}</div>
            <div className="gp-quote">{l.reason}</div>
          </div>
        ))}
      </div>
    </>
  );
}
