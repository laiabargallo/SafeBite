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
  report_dismiss: "Aviso descartado", report_reviewing: "Aviso en revisión", set_settings: "Cambiar ajustes", other: "Otro",
};
export const placeName = (places: AdminPlace[], id: string) => places.find(p => p.id === id)?.name ?? "(local borrado)";
