import { describe, expect, it } from "vitest";
import { summarizeUsage, validateLimits } from "./usage";
import type { LimitRow, UsageRow } from "../cloud";

const limits: LimitRow[] = [
  { op: "search", daily_limit: 10, monthly_limit: 100, enabled: true },
  { op: "details", daily_limit: 10, monthly_limit: 100, enabled: true },
  { op: "photo", daily_limit: 50, monthly_limit: 500, enabled: false },
  { op: "autocomplete", daily_limit: 10, monthly_limit: 100, enabled: true },
];
const row = (day: string, op: UsageRow["op"], sku: string, calls: number, blocked = 0, errors = 0): UsageRow => ({ day, op, sku, calls, blocked, errors });
const TODAY = "2026-06-15";

describe("summarizeUsage", () => {
  const rows = [
    row("2026-06-15", "search", "text_search_enterprise_atmosphere", 4, 1, 0),
    row("2026-06-15", "search", "text_search_pro", 2, 0, 1),
    row("2026-06-10", "search", "text_search_enterprise_atmosphere", 1500, 0, 0),
    row("2026-05-31", "search", "text_search_enterprise_atmosphere", 9999, 0, 0), // mes anterior: no cuenta
    row("2026-06-15", "photo", "place_photo", 3),
  ];
  const s = summarizeUsage(rows, limits, TODAY);
  const op = (o: string) => s.ops.find(x => x.op === o)!;
  it("separa hoy y mes y no mezcla meses", () => {
    expect(op("search").today).toEqual({ calls: 6, blocked: 1, errors: 1 });
    expect(op("search").month.calls).toBe(1506);
    expect(op("photo").month.calls).toBe(3);
  });
  it("porcentaje de límite acotado a 100 y estado desactivado visible", () => {
    expect(op("search").dailyPct).toBe(60);
    expect(op("search").monthlyPct).toBe(100);
    expect(op("photo").enabled).toBe(false);
  });
  it("coste estimado del mes con tope gratuito por SKU: 1.504 Enterprise+Atmosphere − 1.000 gratis; fotos dentro del tope", () => {
    const l = Object.fromEntries(s.estimate.lines.map(x => [x.sku, x.cost]));
    expect(l.text_search_enterprise_atmosphere).toBe(20.16); // 504 × 40 $/1000
    expect(l.place_photo).toBe(0);
    expect(l.text_search_pro).toBe(0);
  });
  it("totales de bloqueadas y errores, y días ordenados del más reciente", () => {
    expect(s.blockedTotal).toBe(1); expect(s.errorsTotal).toBe(1);
    expect(s.days[0].day).toBe("2026-06-15");
    expect(s.days.map(d => d.day)).toEqual([...s.days.map(d => d.day)].sort().reverse());
  });
  it("sin datos no falla", () => {
    const e = summarizeUsage([], limits, TODAY);
    expect(e.estimate.total).toBe(0); expect(e.days).toEqual([]);
  });
});

describe("validateLimits", () => {
  it.each([[10, 100, null], [0, 0, null], [-1, 10, "negativos"], [10, 5, "mensual"], [1.5, 10, "enteros"], [2_000_000, 3_000_000, "alto"]] as const)("%s/%s", (d, m, frag) => {
    const r = validateLimits(d, m);
    if (frag === null) expect(r).toBeNull(); else expect(r).toContain(frag);
  });
});
