import { useCallback, useEffect, useMemo, useState } from "react";
import { adminEvidence, adminLogList, adminPlaces, adminReports, DEFAULT_SETTINGS, fetchSettings, MIGRATION_002_MISSING, MIGRATION_003_MISSING, type AdminPlace, type AdminReport, type LogEntry, type Settings } from "./cloud";
import type { EvidenceRecord } from "./verification";
import { EVIDENCE_PROBLEM_TEXT } from "./admin/labels";
import { duplicatePairs, openReports, reviewQueues } from "./admin/logic";
import { type Ctx } from "./admin/ui";
import Proposals from "./admin/Proposals";
import Usage from "./admin/Usage";
import EvidenceForm from "./admin/EvidenceForm";
import Incidents from "./admin/Incidents";
import Expiry from "./admin/Expiry";
import History from "./admin/History";
import Duplicates from "./admin/Duplicates";

type Tab = "proposals" | "evidence" | "incidents" | "expiry" | "history" | "duplicates" | "usage";

/** Panel de moderación: solo se muestra a la persona administradora (y la base de datos lo exige con RLS). Está en español: es una herramienta interna. */
/** Traduce los errores de las RPC de moderación a mensajes legibles. */
function adminError(m: string): string {
  if (m === MIGRATION_003_MISSING) return "Falta aplicar la migración 003 en Supabase (ver supabase/MIGRATIONS.md).";
  if (m === "REASON_REQUIRED" || m.includes("reason_required")) return "El motivo es obligatorio (mínimo 3 caracteres).";
  if (m.includes("forbidden")) return "No tienes permiso de administración.";
  if (m.includes("evidence_insufficient")) return "La evidencia no basta para verificar: " + m.split("evidence_insufficient:")[1]?.split(",").map(c => EVIDENCE_PROBLEM_TEXT[c] ?? c).join(" · ");
  return m;
}

export default function Admin({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [tab, setTab] = useState<Tab>("proposals");
  const [places, setPlaces] = useState<AdminPlace[]>([]);
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [mig002, setMig002] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [evPlace, setEvPlace] = useState("");
  const [now, setNow] = useState(() => new Date());

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setNow(new Date());
      setPlaces(await adminPlaces());
      setSettings(await fetchSettings());
      try {
        const [e, r, l] = await Promise.all([adminEvidence(), adminReports(), adminLogList()]);
        setEvidence(e); setReports(r); setLog(l); setMig002(false);
      } catch (x) {
        if (x instanceof Error && x.message === MIGRATION_002_MISSING) { setMig002(true); setEvidence([]); setReports([]); setLog([]); }
        else throw x;
      }
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  }, []);
  // La carga inicial se difiere un tick: así el efecto no actualiza el estado de forma síncrona.
  useEffect(() => { const t = setTimeout(() => void load(), 0); return () => clearTimeout(t); }, [load]);

  const act = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true); setMsg("");
    try { await fn(); } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setMsg(adminError(m));
    }
    await load(); onChanged();
  }, [load, onChanged]);

  const c: Ctx = { places, evidence, reports, log, settings, now, busy, mig002, act, goEvidence: id => { setEvPlace(id); setTab("evidence"); } };
  const q = useMemo(() => reviewQueues(places, evidence, now, { reviewDays: settings.reviewDays, warnDays: settings.warnDays }), [places, evidence, now, settings]);
  const count: Partial<Record<Tab, number>> = {
    proposals: places.filter(p => p.status === "pending").length,
    incidents: openReports(reports).length,
    expiry: q.expired.length + q.due.length,
    duplicates: duplicatePairs(places).length,
  };
  const TABS: { k: Tab; label: string }[] = [
    { k: "proposals", label: "Propuestas" }, { k: "evidence", label: "Evidencia" }, { k: "incidents", label: "Incidencias" },
    { k: "expiry", label: "Caducidades" }, { k: "history", label: "Historial" }, { k: "duplicates", label: "Duplicados" }, { k: "usage", label: "Consumo y costes" },
  ];

  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }} onClose={onClose} className="admin">
      <div className="admin-head">
        <h3 style={{ margin: 0 }}>Moderación</h3>
        <button className="secondary" onClick={onClose}>Cerrar</button>
      </div>
      <div className="admin-tabs">
        {TABS.map(x => <button key={x.k} className={"chip" + (tab === x.k ? " on" : "")} onClick={() => setTab(x.k)}>{x.label}{count[x.k] ? <b className="tabn">{count[x.k]}</b> : null}</button>)}
      </div>
      {mig002 && <p className="muted migwarn">Migración 002 sin aplicar: evidencia, incidencias, historial y periodo de revisión no están disponibles. Las propuestas funcionan como antes.</p>}
      {msg && <p className="muted" style={{ color: "#a52714" }} role="alert">{msg}</p>}
      {busy && <p className="muted">Cargando…</p>}
      {tab === "proposals" && <Proposals c={c} />}
      {tab === "evidence" && <EvidenceForm c={c} placeId={evPlace} setPlaceId={setEvPlace} />}
      {tab === "incidents" && <Incidents c={c} />}
      {tab === "expiry" && <Expiry c={c} />}
      {tab === "history" && <History c={c} />}
      {tab === "duplicates" && <Duplicates c={c} />}
      {tab === "usage" && <Usage />}
    </dialog>
  );
}
