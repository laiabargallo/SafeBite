// Reportes de problemas: validación y límites de envío. Los mismos límites los aplica la base de datos (trigger), esto es para avisar antes.

export const REPORT_REASONS = ["cross_contact", "adverse", "wrong_info", "closed", "menu_changed", "protocol_changed", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_LIMITS = { maxDetails: 500, perDay: 5, perPlacePerDay: 1, maxOpen: 20 } as const;

export type ReportError = "reason" | "details_long" | "details_link";
const LINK = /https?:\/\/|www\./i;

/** El texto es opcional y corto; los enlaces se rechazan (anti-spam). La interfaz pide no incluir datos médicos ni personales. */
export function validateReport(r: { reason: string; details?: string }): ReportError[] {
  const errs: ReportError[] = [];
  if (!(REPORT_REASONS as readonly string[]).includes(r.reason)) errs.push("reason");
  const d = r.details ?? "";
  if (d.length > REPORT_LIMITS.maxDetails) errs.push("details_long");
  if (LINK.test(d)) errs.push("details_link");
  return errs;
}

export interface ReportHistory { placeRef: string; createdAt: string; status: "open" | "reviewing" | "dismissed" | "accepted" }
export type LimitError = "daily_limit" | "place_limit" | "open_limit";
export function checkLimits(history: ReportHistory[], placeRef: string, now: Date): LimitError | null {
  const since = now.getTime() - 86_400_000;
  const recent = history.filter(h => Date.parse(h.createdAt) >= since);
  if (recent.length >= REPORT_LIMITS.perDay) return "daily_limit";
  if (recent.some(h => h.placeRef === placeRef)) return "place_limit";
  if (history.filter(h => h.status === "open" || h.status === "reviewing").length >= REPORT_LIMITS.maxOpen) return "open_limit";
  return null;
}
