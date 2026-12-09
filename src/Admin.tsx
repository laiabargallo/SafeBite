import { useCallback, useEffect, useState } from "react";
import { adminDelete, adminList, adminUpdate, type AdminPlace } from "./cloud";
import { verificationOf } from "./classification";

type Tab = AdminPlace["status"];
const TABS: { k: Tab; label: string }[] = [
  { k: "pending", label: "Pendientes" },
  { k: "approved", label: "Aprobados" },
  { k: "rejected", label: "Rechazados" },
];
// Niveles DECLARADOS (lo que se afirma del local). Aprobar un local no lo verifica.
const LEVELS: Record<number, string> = { 0: "Sin información suficiente", 1: "Opciones sin gluten", 2: "Protocolo declarado", 3: "100 % sin gluten declarado" };

/** La verificación pide una nota con la evidencia (qué se comprobó y dónde); la fecha la pone la base de datos. */
function askEvidence(name: string): string | null {
  const note = window.prompt(`Verificar «${name}»\n\nDescribe la evidencia (qué has comprobado y dónde: web oficial, carta, llamada al local…). Mínimo 10 caracteres.`);
  if (note == null) return null;
  if (note.trim().length < 10) { window.alert("La nota de evidencia es demasiado corta; no se verifica."); return null; }
  return note.trim();
}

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
            <h3>{r.name} {verificationOf(r) && "(verificado)"}</h3>
            <div className="muted">{[r.cuisine, r.address, r.city].filter(Boolean).join(" · ")}</div>
            <div className="muted">
              <a href={`https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">Ver ubicación ↗</a>
              {r.source_url && <> · <a href={r.source_url} target="_blank" rel="noreferrer">Prueba ↗</a></>}
              {" · "}{new Date(r.created_at).toLocaleDateString()}
            </div>
            {r.notes && <p className="gp-quote">{r.notes}</p>}
            {verificationOf(r) && <p className="muted">Verificado el {new Date(r.verified_at as string).toLocaleDateString()}: {r.verification_note}</p>}
            {r.verified && !verificationOf(r) && <p className="muted" style={{ color: "#a52714" }}>Marcado como verificado sin evidencia registrada: no se muestra como verificado.</p>}
            <label className="muted">Nivel:{" "}
              <select value={r.level} onChange={e => act(() => adminUpdate(r.id, { level: Number(e.target.value) }))}>
                {[0, 1, 2, 3].map(l => <option key={l} value={l}>{LEVELS[l]}</option>)}
              </select>
            </label>
            <div className="admin-actions">
              {r.status !== "approved" && <button className="chip on" onClick={() => act(() => adminUpdate(r.id, { status: "approved" }))}>Aprobar (sin verificar)</button>}
              {!verificationOf(r) && <button className="chip" onClick={() => { const note = askEvidence(r.name); if (note) void act(() => adminUpdate(r.id, { status: "approved", verified: true, verification_note: note })); }}>Verificar con evidencia…</button>}
              {r.verified && <button className="chip" onClick={() => act(() => adminUpdate(r.id, { verified: false }))}>Quitar verificación</button>}
              {r.status !== "rejected" && <button className="chip" onClick={() => act(() => adminUpdate(r.id, { status: "rejected", verified: false }))}>Rechazar</button>}
              <button className="chip" onClick={() => { if (confirm(`¿Borrar «${r.name}» para siempre?`)) void act(() => adminDelete(r.id)); }}>Borrar</button>
            </div>
          </div>
        ))}
      </div>
    </dialog>
  );
}
