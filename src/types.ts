// Nivel de seguridad celíaca:
// 1 = Opciones sin gluten (sin garantías de contaminación cruzada)
// 2 = Protocolo (cocina/utensilios separados para pedidos sin gluten)
// 3 = 100% sin gluten (cocina totalmente libre de gluten)
export type SafetyLevel = 1 | 2 | 3;

// osm = OpenStreetMap · curated = comprobado por SafeBite · user = propuesto por un usuario
export type Source = "osm" | "curated" | "user";

export const SOURCE_LABEL: Record<Source, string> = {
  osm: "OpenStreetMap (sin verificar)",
  curated: "Comprobado por SafeBite",
  user: "Propuesto por un usuario (sin verificar)",
};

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

export const LEVEL_INFO: Record<SafetyLevel, { label: string; color: string; desc: string }> = {
  1: { label: "Opciones sin gluten", color: "#e0a100", desc: "Tiene platos sin gluten, sin garantía de contaminación cruzada." },
  2: { label: "Con protocolo", color: "#2f8f5b", desc: "Utensilios y zona separados para pedidos sin gluten." },
  3: { label: "100% sin gluten", color: "#1565c0", desc: "Toda la cocina está libre de gluten." },
};
