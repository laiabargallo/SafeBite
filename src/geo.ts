// Distancia en línea recta entre dos puntos (haversine). Solo para mostrar «a 0,4 km» desde el centro de la búsqueda.
export interface LatLng { lat: number; lng: number }
export function distKm(a: LatLng, b: LatLng): number {
  const R = 6371, rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const fmtKm = (km: number, lang: string): string => km.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
