import { useCallback, useEffect, useMemo, useState } from "react";
import { adminEvidence, adminLogList, adminPlaces, adminReports, DEFAULT_SETTINGS, fetchSettings, LOG_FAILED, MIGRATION_002_MISSING, type AdminPlace, type AdminReport, type LogEntry, type Settings } from "./cloud";
import type { EvidenceRecord } from "./verification";
import { duplicatePairs, openReports, reviewQueues } from "./admin/logic";
import { type Ctx } from "./admin/ui";
import Proposals from "./admin/Proposals";
import EvidenceForm from "./admin/EvidenceForm";
import Incidents from "./admin/Incidents";
import Expiry from "./admin/Expiry";
import History from "./admin/History";
import Duplicates from "./admin/Duplicates";

type Tab = "proposals" | "evidence" | "incidents" | "expiry" | "history" | "duplicates";

/** Panel de moderación: solo se muestra a la persona administradora (y la base de datos lo exige con RLS). Está en español: es una herramienta interna. */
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
  useEffect(() => { void load(); }, [load]);

  const act = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true); setMsg("");
    try { await fn(); } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setMsg(m.startsWith(LOG_FAILED) ? "La acción se hizo, pero no se pudo anotar en el registro de decisiones. Revísalo." : m);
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
    { k: "expiry", label: "Caducidades" }, { k: "history", label: "Historial" }, { k: "duplicates", label: "Duplicados" },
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
    </dialog>
  );
}
