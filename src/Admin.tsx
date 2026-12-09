import { useCallback, useEffect, useState } from "react";
import { adminDelete, adminList, adminUpdate, type AdminPlace } from "./cloud";

type Tab = AdminPlace["status"];
const TABS: { k: Tab; label: string }[] = [
  { k: "pending", label: "Pendientes" },
  { k: "approved", label: "Aprobados" },
  { k: "rejected", label: "Rechazados" },
];
const LEVELS: Record<number, string> = { 1: "Tiene opciones", 2: "Protocolo", 3: "100 % sin gluten" };

/** Panel de moderación: solo se muestra a la persona administradora. */
export default function Admin({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [tab, setTab] = useState<Tab>("pending");
  const [rows, setRows] = useState<AdminPlace[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (t: Tab) => {
    setBusy(true); setMsg("");
    try { setRows(await adminList(t)); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  }, []);
  useEffect(() => { void load(tab); }, [tab, load]);

  async function act(fn: () => Promise<void>) {
    setBusy(true); setMsg("");
    try { await fn(); await load(tab); onChanged(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); setBusy(false); }
  }

  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }} onClose={onClose} className="admin">
      <div className="admin-head">
        <h3 style={{ margin: 0 }}>Moderación</h3>
        <button className="secondary" onClick={onClose}>Cerrar</button>
      </div>
      <div className="admin-tabs">
        {TABS.map(x => <button key={x.k} className={"chip" + (tab === x.k ? " on" : "")} onClick={() => setTab(x.k)}>{x.label}</button>)}
      </div>
      {msg && <p className="muted" style={{ color: "#a52714" }}>{msg}</p>}
      {busy && <p className="muted">Cargando…</p>}
      {!busy && rows.length === 0 && !msg && <p className="muted">No hay nada aquí.</p>}
      <div className="admin-list">
        {rows.map(r => (
          <div className="card admin-card" key={r.id}>
            <h3>{r.name} {r.verified && "✔"}</h3>
            <div className="muted">{[r.cuisine, r.address, r.city].filter(Boolean).join(" · ")}</div>
            <div className="muted">
              <a href={`https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">Ver ubicación ↗</a>
              {r.source_url && <> · <a href={r.source_url} target="_blank" rel="noreferrer">Prueba ↗</a></>}
              {" · "}{new Date(r.created_at).toLocaleDateString()}
            </div>
            {r.notes && <p className="gp-quote">{r.notes}</p>}
            <label className="muted">Nivel:{" "}
              <select value={r.level} onChange={e => act(() => adminUpdate(r.id, { level: Number(e.target.value) }))}>
                {[1, 2, 3].map(l => <option key={l} value={l}>{LEVELS[l]}</option>)}
              </select>
            </label>
            <div className="admin-actions">
              {r.status !== "approved" && <button className="chip on" onClick={() => act(() => adminUpdate(r.id, { status: "approved" }))}>Aprobar</button>}
              {!r.verified && <button className="chip" onClick={() => act(() => adminUpdate(r.id, { status: "approved", verified: true }))}>Aprobar y verificar ✔</button>}
              {r.verified && <button className="chip" onClick={() => act(() => adminUpdate(r.id, { verified: false }))}>Quitar verificado</button>}
              {r.status !== "rejected" && <button className="chip" onClick={() => act(() => adminUpdate(r.id, { status: "rejected", verified: false }))}>Rechazar</button>}
              <button className="chip" onClick={() => { if (confirm(`¿Borrar «${r.name}» para siempre?`)) void act(() => adminDelete(r.id)); }}>Borrar</button>
            </div>
          </div>
        ))}
      </div>
    </dialog>
  );
}
