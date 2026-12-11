import type { SafetyLevel, SourceKind, Verification } from "./classification";
import type { EvidenceRecord, ReviewState } from "./verification";
export type { SafetyLevel, SourceKind, Trust, Verification } from "./classification";

// Dos conceptos independientes (ver classification.ts):
//   level   = lo que se DECLARA del local: 0 sin información suficiente · 1 opciones sin gluten · 2 protocolo declarado · 3 100% sin gluten declarado.
//   sources + verification = de dónde sale la información y si SafeBite la ha comprobado (solo con evidencia registrada).
export interface Restaurant {
  id: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  cuisine: string;
  level: SafetyLevel;
  sources: SourceKind[]; // un local puede tener varias fuentes
  verification?: Verification; // solo existe si SafeBite lo ha comprobado y la comprobación sigue vigente
  expired?: { at: string }; // última comprobación ya caducada: historial, no cuenta como verificación
  inReview?: { at: string }; // pendiente de nueva revisión: la comprobación anterior es historial, no cuenta como vigente
  evidence?: EvidenceRecord[]; // historial de evidencia (declarada por el local o comprobada por SafeBite)
  review?: ReviewState; // pendiente / verificado / pendiente de revisión / caducado
  notes: string;
  googlePlaceId?: string; // solo el identificador (Google permite conservarlo); nunca contenido de Google
  sourceUrl?: string; // enlace a la prueba (web, carta o Instagram del local)
}

// Los textos de cada nivel están en i18n.ts (level.N.label / level.N.desc)
export const LEVEL_COLOR: Record<SafetyLevel, string> = { 0: "#56616B", 1: "#0B5A66", 2: "#2441A8", 3: "#1D4A38" };
