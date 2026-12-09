import { monthlyEstimate, type CostSummary, type Usage } from "../costs";
import type { ApiOp, LimitRow, UsageRow } from "../cloud";

export const OP_LABEL: Record<ApiOp, string> = { search: "Búsquedas de texto", details: "Detalles de un sitio", photo: "Fotos", autocomplete: "Autocompletar" };
export const OPS: ApiOp[] = ["search", "details", "photo", "autocomplete"];

export interface Counts { calls: number; blocked: number; errors: number }
export interface OpSummary { op: ApiOp; today: Counts; month: Counts; daily: number; monthly: number; enabled: boolean; dailyPct: number; monthlyPct: number }
export interface UsageSummary { ops: OpSummary[]; estimate: CostSummary; days: ({ day: string } & Counts)[]; blockedTotal: number; errorsTotal: number }

const zero = (): Counts => ({ calls: 0, blocked: 0, errors: 0 });
const add = (a: Counts, r: Counts) => { a.calls += r.calls; a.blocked += r.blocked; a.errors += r.errors; };
const pct = (n: number, max: number) => (max <= 0 ? 100 : Math.min(100, Math.round((n / max) * 100)));

/** Agrega las filas diarias (día, operación, SKU) en el resumen del panel. `today` es el día actual en formato YYYY-MM-DD (UTC, como la base de datos). */
export function summarizeUsage(rows: UsageRow[], limits: LimitRow[], today: string): UsageSummary {
  const month = today.slice(0, 7);
  const lim = new Map(limits.map(l => [l.op, l]));
  const bySku: Usage = {};
  const days = new Map<string, Counts>();
  const ops = OPS.map<OpSummary>(op => {
    const t = zero(), m = zero();
    for (const r of rows) {
      if (r.op !== op) continue;
      if (r.day === today) add(t, r);
      if (r.day.startsWith(month)) { add(m, r); bySku[r.sku] = (bySku[r.sku] ?? 0) + r.calls; }
    }
    const l = lim.get(op);
    const daily = l?.daily_limit ?? 0, monthly = l?.monthly_limit ?? 0;
    return { op, today: t, month: m, daily, monthly, enabled: l?.enabled ?? false, dailyPct: pct(t.calls, daily), monthlyPct: pct(m.calls, monthly) };
  });
  for (const r of rows) { const d = days.get(r.day) ?? zero(); add(d, r); days.set(r.day, d); }
  const list = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 14).map(([day, c]) => ({ day, ...c }));
  return {
    ops, estimate: monthlyEstimate(bySku), days: list,
    blockedTotal: ops.reduce((n, o) => n + o.month.blocked, 0), errorsTotal: ops.reduce((n, o) => n + o.month.errors, 0),
  };
}

/** Valida los límites que escribe la persona antes de enviarlos (la base de datos los vuelve a comprobar). */
export function validateLimits(daily: number, monthly: number): string | null {
  if (!Number.isInteger(daily) || !Number.isInteger(monthly)) return "Los límites deben ser números enteros.";
  if (daily < 0 || monthly < 0) return "Los límites no pueden ser negativos.";
  if (monthly < daily) return "El límite mensual no puede ser menor que el diario.";
  if (daily > 1_000_000 || monthly > 100_000_000) return "Valor demasiado alto.";
  return null;
}
