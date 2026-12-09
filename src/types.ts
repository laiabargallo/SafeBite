// Nivel de seguridad celíaca:
// 1 = Opciones sin gluten (sin garantías de contaminación cruzada)
// 2 = Protocolo (cocina/utensilios separados para pedidos sin gluten)
// 3 = 100% sin gluten (cocina totalmente libre de gluten)
export type SafetyLevel = 1 | 2 | 3;

// osm = OpenStreetMap · curated = comprobado por SafeBite · user = propuesto por un usuario
export type Source = "osm" | "curated" | "user";

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  cuisine: string;
  level: SafetyLevel;
  verified: boolean; // verificado por la comunidad celíaca
  notes: string;
  source: Source;
  sourceUrl?: string; // enlace a la prueba (web, carta o Instagram del local)
}

// Los textos de cada nivel están en i18n.ts (level.N.label / level.N.desc)
export const LEVEL_COLOR: Record<SafetyLevel, string> = { 1: "#F59E0B", 2: "#8B5CF6", 3: "#2563EB" };
