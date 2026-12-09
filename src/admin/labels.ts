import type { AdminPlace } from "../cloud";

export const dayStr = (s?: string | null) => (s ? new Date(s).toLocaleDateString("es", { timeZone: "UTC" }) : "—");
export const LEVELS: Record<number, string> = { 0: "Sin información suficiente", 1: "Opciones sin gluten", 2: "Protocolo declarado", 3: "100 % sin gluten declarado" };
export const REASON_LABEL: Record<string, string> = {
  cross_contact: "Contaminación cruzada", adverse: "Experiencia adversa", wrong_info: "Información incorrecta", closed: "Local cerrado",
  menu_changed: "Ha cambiado la carta", protocol_changed: "Ha cambiado el protocolo", other: "Otro",
};
export const ACTION_LABEL: Record<string, string> = {
  approve: "Aprobar", reject: "Rechazar", delete: "Borrar", set_level: "Cambiar nivel", verify: "Verificar", unverify: "Quitar verificación",
  add_evidence: "Añadir evidencia", request_review: "Pedir revisión", clear_review: "Quitar marca de revisión", report_accept: "Aviso aceptado",
  report_dismiss: "Aviso descartado", report_reviewing: "Aviso en revisión", set_settings: "Cambiar ajustes", set_limits: "Cambiar límites de consumo", other: "Otro",
};
export const placeName = (places: AdminPlace[], id: string) => places.find(p => p.id === id)?.name ?? "(local borrado)";

/** Motivos por los que una evidencia no basta para verificar (mismos códigos que assessEvidence y evidence_problems). */
export const EVIDENCE_PROBLEM_TEXT: Record<string, string> = {
  not_checked: "Solo una comprobación de SafeBite puede verificar (lo declarado por el local no basta).",
  too_few: "Responde al menos 3 características con Sí o No.",
  contradiction: "Hay una contradicción: «cocina exclusiva» no es compatible con una separación marcada como «No».",
  level3_needs_exclusive: "El nivel 3 exige cocina exclusivamente sin gluten = Sí.",
  level2_needs_protocol: "El nivel 2 exige protocolo de contaminación cruzada = Sí o al menos dos separaciones en Sí.",
};
