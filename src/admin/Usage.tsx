import { useCallback, useEffect, useMemo, useState } from "react";
import { adminLimits, adminSetLimits, adminUsage, MIGRATION_003_MISSING, type LimitRow, type UsageRow } from "../cloud";
import { PRICING_SOURCE } from "../costs";
import { OPS, OP_LABEL, summarizeUsage, validateLimits } from "./usage";
import { ReasonAction } from "./ui";

const usd = (n: number | null) => (n == null ? "—" : new Intl.NumberFormat("es", { style: "currency", currency: "USD" }).format(n));
const num = (n: number) => new Intl.NumberFormat("es").format(n);

/** Panel «Consumo y costes»: contadores de las peticiones facturables que hace el servidor a Google, límites internos y coste ESTIMADO. */
export default function Usage() {
  const [rows, setRows] = useState<UsageRow[]>([]);
  const [limits, setLimits] = useState<LimitRow[]>([]);
  const [edit, setEdit] = useState<Record<string, { daily: string; monthly: string; enabled: boolean }>>({});
  const [err, setErr] = useState("");
  const [missing, setMissing] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setErr("");
    try {
      const [u, l] = await Promise.all([adminUsage(62), adminLimits()]);
      setRows(u); setLimits(l); setMissing(false);
      setEdit(Object.fromEntries(l.map(x => [x.op, { daily: String(x.daily_limit), monthly: String(x.monthly_limit), enabled: x.enabled }])));
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (m === MIGRATION_003_MISSING) setMissing(true); else setErr(m);
    }
    setLoading(false);
  }, []);
  useEffect(() => { const t = setTimeout(() => void load(), 0); return () => clearTimeout(t); }, [load]);

  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const sum = useMemo(() => summarizeUsage(rows, limits, today), [rows, limits, today]);

  const save = (op: LimitRow["op"]) => async (reason: string) => {
    const e = edit[op];
    const daily = Number(e.daily), monthly = Number(e.monthly);
    const bad = validateLimits(daily, monthly);
    if (bad) { setErr(bad); return; }
    setErr("");
    try { await adminSetLimits({ op, daily_limit: daily, monthly_limit: monthly, enabled: e.enabled }, reason); await load(); }
    catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
  };

  return (
    <div className="usage">
      <p className="muted">
        Cuenta las peticiones <b>facturables que el servidor de SafeBite hace a Google Places</b> (búsquedas, detalles, fotos y autocompletar). El coste es una <b>estimación interna</b> con la lista de precios
        global de Google ({PRICING_SOURCE.updated}); <b>no es tu factura</b>. No incluye la carga del mapa (la factura Google al navegador) ni otras APIs, y supone que esta es la única actividad de la cuenta de facturación (topes gratuitos por SKU, no un crédito general).
        No se guardan IP, búsquedas, ubicaciones ni datos personales: solo contadores por día, operación y SKU.
      </p>
      {missing && <p className="muted migwarn">Falta aplicar la migración 003: aún no hay contadores ni límites.</p>}
      {err && <p className="muted" role="alert" style={{ color: "#a52714" }}>{err}</p>}
      {loading && <p className="muted">Cargando…</p>}
      {!missing && !loading && (
        <>
          <div className="usage-kpis">
            <div className="card admin-card"><b>{usd(sum.estimate.total)}</b><div className="muted">coste estimado del mes (no es la factura)</div></div>
            <div className="card admin-card"><b>{num(sum.blockedTotal)}</b><div className="muted">peticiones bloqueadas por límites este mes</div></div>
            <div className="card admin-card"><b>{num(sum.errorsTotal)}</b><div className="muted">errores de Google este mes</div></div>
          </div>

          <h4>Por operación</h4>
          <div className="usage-wrap"><table className="usage-table" data-testid="usage-ops">
            <thead><tr><th>Operación</th><th>Hoy</th><th>Límite diario</th><th>Este mes</th><th>Límite mensual</th><th>Bloqueadas (mes)</th><th>Errores (mes)</th><th>Estado</th></tr></thead>
            <tbody>
              {sum.ops.map(o => (
                <tr key={o.op} data-op={o.op}>
                  <td>{OP_LABEL[o.op]}</td>
                  <td>{num(o.today.calls)}</td>
                  <td><span className="bar" role="img" aria-label={`${o.dailyPct}% del límite diario`}><i className={o.dailyPct >= 90 ? "hot" : ""} style={{ width: o.dailyPct + "%" }} /></span> {num(o.daily)}</td>
                  <td>{num(o.month.calls)}</td>
                  <td><span className="bar" role="img" aria-label={`${o.monthlyPct}% del límite mensual`}><i className={o.monthlyPct >= 90 ? "hot" : ""} style={{ width: o.monthlyPct + "%" }} /></span> {num(o.monthly)}</td>
                  <td>{num(o.month.blocked)}</td>
                  <td>{num(o.month.errors)}</td>
                  <td>{!o.enabled ? "Desactivada" : o.dailyPct >= 100 || o.monthlyPct >= 100 ? "Límite alcanzado" : "Activa"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>

          <h4>Coste estimado del mes por SKU</h4>
          <div className="usage-wrap"><table className="usage-table" data-testid="usage-sku">
            <thead><tr><th>SKU (nombre oficial)</th><th>Peticiones</th><th>Gratis al mes</th><th>Coste estimado</th></tr></thead>
            <tbody>
              {sum.estimate.lines.length === 0 && <tr><td colSpan={4} className="muted">Sin consumo este mes.</td></tr>}
              {sum.estimate.lines.map(l => (
                <tr key={l.sku}><td>{l.official}</td><td>{num(l.events)}</td><td>{Number.isFinite(l.freeCap) ? num(l.freeCap) : "ilimitado"}</td><td>{usd(l.cost)}</td></tr>
              ))}
              {sum.estimate.unknownSkus.length > 0 && <tr><td colSpan={4} className="muted">Sin precio conocido (no suman): {sum.estimate.unknownSkus.join(", ")}</td></tr>}
            </tbody>
          </table></div>

          <h4>Límites internos</h4>
          <p className="muted">Al llegar al límite el servidor <b>deja de hacer nuevas peticiones facturables</b> a Google (la web sigue funcionando sin las funciones de Google). Son un freno propio: los topes de cuota y las alertas de presupuesto de Google Cloud se configuran aparte (ver docs/google-cloud-setup.md; las alertas avisan, no detienen la facturación).</p>
          <div className="admin-list">
            {limits.map(l => {
              const e = edit[l.op];
              if (!e) return null;
              return (
                <div className="card admin-card" key={l.op} data-limit={l.op}>
                  <h3>{OP_LABEL[l.op]}</h3>
                  <div className="row2">
                    <label className="lbl">Máximo diario<input type="number" min={0} value={e.daily} onChange={ev => setEdit({ ...edit, [l.op]: { ...e, daily: ev.target.value } })} /></label>
                    <label className="lbl">Máximo mensual<input type="number" min={0} value={e.monthly} onChange={ev => setEdit({ ...edit, [l.op]: { ...e, monthly: ev.target.value } })} /></label>
                    <label className="lbl inline"><input type="checkbox" checked={e.enabled} onChange={ev => setEdit({ ...edit, [l.op]: { ...e, enabled: ev.target.checked } })} /> Operación activa</label>
                  </div>
                  <div className="admin-actions"><ReasonAction label={`Guardar límites de «${OP_LABEL[l.op]}»`} onDo={save(l.op)} /></div>
                </div>
              );
            })}
          </div>

          <h4>Últimos días</h4>
          <div className="usage-wrap"><table className="usage-table" data-testid="usage-days">
            <thead><tr><th>Día (UTC)</th><th>Peticiones</th><th>Bloqueadas</th><th>Errores</th></tr></thead>
            <tbody>
              {sum.days.length === 0 && <tr><td colSpan={4} className="muted">Sin datos todavía.</td></tr>}
              {sum.days.map(d => <tr key={d.day}><td>{d.day}</td><td>{num(d.calls)}</td><td>{num(d.blocked)}</td><td>{num(d.errors)}</td></tr>)}
            </tbody>
          </table></div>
          <p className="muted">Operaciones: {OPS.map(o => OP_LABEL[o]).join(" · ")}. Las peticiones se cuentan al reservar cupo (antes de llamar a Google); un error de Google también cuenta como petición porque podría facturarse.</p>
        </>
      )}
    </div>
  );
}
