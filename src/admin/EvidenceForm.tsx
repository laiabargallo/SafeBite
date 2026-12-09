import { useState } from "react";
import { adminRecordEvidence } from "../cloud";
import { EVIDENCE_BASES, EVIDENCE_SOURCES, FEATURE_KEYS, assessEvidence, emptyFeatures, validateEvidence, type EvidenceRecord, type Features, type Tri } from "../verification";
import { ReasonAction, type Ctx } from "./ui";
import { EVIDENCE_PROBLEM_TEXT, dayStr } from "./labels";

const SOURCE_LABEL: Record<string, string> = { official_site: "Web oficial", menu_document: "Carta o documento", phone_call: "Llamada", visit: "Visita", certification: "Certificación", other: "Otra fuente" };
const FEATURE_LABEL: Record<string, string> = {
  exclusiveKitchen: "Cocina exclusivamente sin gluten", separateArea: "Zona de preparación separada", separateUtensils: "Utensilios separados",
  dedicatedFryer: "Freidora dedicada", separateStorage: "Almacenamiento separado", staffTraining: "Formación del personal", crossContactProtocol: "Protocolo de contaminación cruzada",
};
const ERR: Record<string, string> = {
  basis: "Elige el origen de la información.", source: "Elige la fuente.", date: "La fecha no es válida.", date_future: "La fecha no puede ser futura.", url: "La web o documento debe empezar por http(s)://",
  features: "Faltan características.", observations_long: "Las observaciones pasan de 500 caracteres.", no_evidence: "Una comprobación de SafeBite necesita una web/documento o una observación de al menos 10 caracteres.",
};
const today = () => new Date().toISOString().slice(0, 10);

/** Registro de evidencia. «Declarado por el local» no verifica nada; solo «Comprobado por SafeBite» (con evidencia) marca el local como verificado. */
export default function EvidenceForm({ c, placeId, setPlaceId }: { c: Ctx; placeId: string; setPlaceId: (id: string) => void }) {
  const [basis, setBasis] = useState<EvidenceRecord["basis"]>("safebite_checked");
  const [source, setSource] = useState<EvidenceRecord["source"]>("official_site");
  const [checkedAt, setCheckedAt] = useState(today());
  const [url, setUrl] = useState("");
  const [obs, setObs] = useState("");
  const [features, setFeatures] = useState<Features>(emptyFeatures());
  const [errs, setErrs] = useState<string[]>([]);
  const list = c.places.filter(p => p.status !== "rejected");
  const place = list.find(p => p.id === placeId);
  const history = c.evidence.filter(e => e.placeId === placeId).sort((a, b) => b.checkedAt.localeCompare(a.checkedAt));
  const rec: EvidenceRecord = { placeId, basis, source, checkedAt, url: url.trim() || undefined, features, observations: obs.trim() || undefined };

  // Guardar una comprobación parcial siempre se puede; VERIFICAR exige evidencia suficiente y coherente con el nivel mostrado.
  const problems = place ? assessEvidence(rec, place.level) : [];
  const save = (verify: boolean) => async (reason: string) => {
    const e = validateEvidence(rec, new Date());
    setErrs(e);
    if (!place || e.length) return;
    await c.act(() => adminRecordEvidence(place.id, rec, verify, reason));
    setObs(""); setUrl(""); setFeatures(emptyFeatures());
  };

  return (
    <div className="evform">
      <p className="muted">Una comprobación de SafeBite es la única que marca un local como verificado, y caduca a los {c.settings.reviewDays} días. Lo que declara el local se guarda aparte y nunca verifica. Ningún dato se da por «sí» si no se marca.</p>
      <label className="lbl">Local
        <select value={placeId} onChange={e => setPlaceId(e.target.value)}>
          <option value="">— elige un local —</option>
          {list.map(p => <option key={p.id} value={p.id}>{p.name} · {p.city || p.address}{p.status === "pending" ? " (pendiente)" : ""}</option>)}
        </select>
      </label>
      {place && (
        <>
          <div className="row2">
            <label className="lbl">Origen de la información
              <select value={basis} onChange={e => setBasis(e.target.value as EvidenceRecord["basis"])}>
                {EVIDENCE_BASES.map(b => <option key={b} value={b}>{b === "venue_declared" ? "Declarado por el local" : "Comprobado por SafeBite"}</option>)}
              </select>
            </label>
            <label className="lbl">Fuente
              <select value={source} onChange={e => setSource(e.target.value as EvidenceRecord["source"])}>
                {EVIDENCE_SOURCES.map(s => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
              </select>
            </label>
            <label className="lbl">Fecha de la comprobación
              <input type="date" value={checkedAt} max={today()} onChange={e => setCheckedAt(e.target.value)} />
            </label>
          </div>
          <label className="lbl">Web oficial o documento de evidencia
            <input type="url" placeholder="https://…" value={url} onChange={e => setUrl(e.target.value)} />
          </label>
          <fieldset className="featgrid">
            <legend>Características (Sí / No / Sin datos)</legend>
            {FEATURE_KEYS.map(k => (
              <label key={k} className="lbl inline">{FEATURE_LABEL[k]}
                <select value={features[k]} onChange={e => setFeatures({ ...features, [k]: e.target.value as Tri })}>
                  <option value="unknown">Sin datos</option><option value="yes">Sí</option><option value="no">No</option>
                </select>
              </label>
            ))}
          </fieldset>
          <label className="lbl">Observaciones del moderador (públicas: sin datos personales)
            <textarea rows={3} maxLength={500} value={obs} onChange={e => setObs(e.target.value)} />
          </label>
          {errs.length > 0 && <ul className="formerr">{errs.map(e => <li key={e}>{ERR[e] ?? e}</li>)}</ul>}
          <div className="admin-actions">
            <ReasonAction label={basis === "safebite_checked" ? "Guardar comprobación parcial (no verifica)" : "Guardar declaración del local"} onDo={save(false)} disabled={c.busy || c.mig002} />
            <ReasonAction label="Guardar y verificar" on onDo={save(true)} disabled={c.busy || c.mig002 || problems.length > 0} />
          </div>
          {problems.length > 0 && (
            <ul className="formerr" data-testid="verify-problems">
              <li><b>Aún no se puede verificar:</b></li>
              {problems.map(x => <li key={x}>{EVIDENCE_PROBLEM_TEXT[x]}</li>)}
            </ul>
          )}
          {c.mig002 && <p className="muted" style={{ color: "#a52714" }}>Falta aplicar la migración 002: aún no se puede guardar evidencia.</p>}
          <h4>Historial de evidencia ({history.length})</h4>
          {history.length === 0 && <p className="muted">Sin evidencia registrada. El local figura como «pendiente de verificación».</p>}
          {history.map((e, i) => (
            <p key={e.id ?? i} className="muted histrow">
              <b>{e.basis === "safebite_checked" ? "Comprobado por SafeBite" : "Declarado por el local"}</b> · {dayStr(e.checkedAt)} · {SOURCE_LABEL[e.source]}
              {e.url && <> · <a href={e.url} target="_blank" rel="noreferrer">enlace ↗</a></>}
              {e.observations && <> · {e.observations}</>}
            </p>
          ))}
        </>
      )}
    </div>
  );
}
