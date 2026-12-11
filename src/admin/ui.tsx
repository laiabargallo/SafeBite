import { useState } from "react";
import type { AdminPlace, AdminReport, LogEntry, Settings } from "../cloud";
import type { EvidenceRecord } from "../verification";

export interface Ctx {
  places: AdminPlace[]; evidence: EvidenceRecord[]; reports: AdminReport[]; log: LogEntry[]; settings: Settings;
  now: Date; busy: boolean; mig002: boolean;
  act: (fn: () => Promise<unknown>) => Promise<void>;
  goEvidence: (placeId: string) => void;
}

/** Botón que pide un motivo (obligatorio, mínimo 3 caracteres) antes de ejecutar una decisión. El motivo queda en el registro. */
export function ReasonAction({ label, onDo, on, disabled, confirm = "Confirmar" }: { label: string; onDo: (reason: string) => Promise<unknown> | unknown; on?: boolean; disabled?: boolean; confirm?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open) return <button className={"chip" + (on ? " on" : "")} disabled={disabled} onClick={() => setOpen(true)}>{label}</button>;
  return (
    <span className="reasonbar">
      <input autoFocus aria-label={`Motivo: ${label}`} placeholder="Motivo de la decisión (obligatorio)" value={reason} maxLength={500} onChange={e => setReason(e.target.value)} />
      <button className="chip on" disabled={reason.trim().length < 3 || disabled} onClick={async () => { await onDo(reason.trim()); setOpen(false); setReason(""); }}>{confirm}: {label}</button>
      <button className="chip" onClick={() => setOpen(false)}>Cancelar</button>
    </span>
  );
}

