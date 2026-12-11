// DATOS SIMULADOS (ficticios): no son locales reales, ni verificaciones reales, ni reseñas, ni fotos de Google.
// Modelan los mismos conceptos que la app: nivel declarado (0–3), fiabilidad (trust) y estado de verificación con fecha.
// `photo: "sim"` = ilustración generada en la propia página (no es una fotografía); `photo: null` = el local no tiene foto.
export const CITIES = [
  { id: "tarragona", name: "Tarragona", sub: "Catalunya" },
  { id: "reus", name: "Reus", sub: "Catalunya" },
  { id: "barcelona", name: "Barcelona", sub: "Catalunya" },
];
const ev = (kind, at, note) => ({ kind, at, note });
export const RESTAURANTS = [
  { id: "r1", name: "Casa Ejemplo del Puerto", type: "restaurant", dist: 0.4, x: 47, y: 44, level: 3, trust: "verified", google: "mentions", photo: "sim", photos: 3,
    ver: { state: "verified", at: "2026-11-18", until: "2027-05-18" }, address: "Carrer Ficticio 12, Tarragona", phone: "+34 000 000 001", web: "casa-ejemplo.invalid",
    protocols: ["utensils", "fryer", "zone", "staff"], caution: null,
    evidence: [ev("visit", "2026-11-18", "Visita de comprobación (texto de ejemplo): cocina separada y fregadora exclusiva."), ev("statement", "2026-10-02", "El local declara que toda la cocina es sin gluten (texto de ejemplo).")] },
  { id: "r2", name: "Forn Demo Rambla", type: "bakery", dist: 0.7, x: 38, y: 52, level: 3, trust: "verified", google: "mentions", photo: "sim", photos: 2,
    ver: { state: "verified", at: "2026-10-27", until: "2027-04-27" }, address: "Rambla Muestra 5, Tarragona", phone: "+34 000 000 002", web: "forn-demo.invalid",
    protocols: ["zone", "supplier", "staff"], caution: null,
    evidence: [ev("visit", "2026-10-27", "Visita de comprobación (texto de ejemplo): obrador independiente."), ev("menu", "2026-10-20", "Carta con alérgenos indicados (texto de ejemplo).")] },
  { id: "r3", name: "Trattoria Muestra", type: "pizzeria", dist: 1.1, x: 58, y: 36, level: 2, trust: "verified", google: "none", photo: "sim", photos: 4,
    ver: { state: "verified", at: "2026-06-20", until: "2026-12-20" }, expiring: 9, address: "Plaça Prueba 3, Tarragona", phone: "+34 000 000 003", web: "trattoria-muestra.invalid",
    protocols: ["utensils", "fryer", "staff"], caution: null,
    evidence: [ev("visit", "2026-06-20", "Visita de comprobación (texto de ejemplo)."), ev("statement", "2026-05-30", "Declara masa y horno específicos (texto de ejemplo).")] },
  { id: "r4", name: "Café Prueba Sol", type: "cafe", dist: 1.3, x: 33, y: 33, level: 1, trust: "declared", google: "none", photo: "sim", photos: 2,
    ver: { state: null }, address: "Avinguda Demo 41, Tarragona", phone: "+34 000 000 004", web: "cafe-prueba.invalid",
    protocols: ["utensils"], caution: null,
    evidence: [ev("statement", "2026-09-14", "El local declara opciones sin gluten (texto de ejemplo).")] },
  { id: "r5", name: "Tapas Simuladas", type: "tapas", dist: 1.8, x: 63, y: 58, level: 1, trust: "declared", google: "mentions", photo: null, photos: 0,
    ver: { state: null }, address: "Carrer Falso 8, Tarragona", phone: "+34 000 000 005", web: null,
    protocols: [], caution: null,
    evidence: [ev("statement", "2026-08-03", "Aportado por la comunidad (texto de ejemplo).")] },
  { id: "r6", name: "Heladería Ficticia", type: "icecream", dist: 2.2, x: 72, y: 47, level: 3, trust: "declared", google: "none", photo: "sim", photos: 1,
    ver: { state: "review_due", at: "2026-04-02" }, address: "Passeig Inventat 2, Tarragona", phone: null, web: "heladeria-ficticia.invalid",
    protocols: ["zone"], caution: null,
    evidence: [ev("visit", "2026-04-02", "Última comprobación (texto de ejemplo); pendiente de nueva revisión.")] },
  { id: "r7", name: "Bistró Demo Plaça", type: "restaurant", dist: 2.6, x: 42, y: 66, level: 2, trust: "declared", google: "mentions", photo: "sim", photos: 3,
    ver: { state: null }, address: "Plaça Ejemplo 1, Tarragona", phone: "+34 000 000 007", web: "bistro-demo.invalid",
    protocols: ["utensils", "zone"], caution: "cross",
    evidence: [ev("statement", "2026-07-12", "El local declara un protocolo (texto de ejemplo).")] },
  { id: "r8", name: "Sushi Ejemplo Norte", type: "restaurant", dist: 3.4, x: 54, y: 27, level: 0, trust: "reviews", google: "mentions", photo: "sim", photos: 2,
    ver: { state: null }, address: "Carrer Norte 77, Tarragona", phone: "+34 000 000 008", web: null,
    protocols: [], caution: null, evidence: [] },
  { id: "r9", name: "Brasería Piloto", type: "grill", dist: 4.9, x: 26, y: 61, level: 1, trust: "declared", google: "none", photo: "sim", photos: 3,
    ver: { state: "expired", at: "2026-02-10" }, address: "Camí Muestra 90, Tarragona", phone: "+34 000 000 009", web: "braseria-piloto.invalid",
    protocols: ["utensils"], caution: null,
    evidence: [ev("visit", "2026-02-10", "Última comprobación (texto de ejemplo); ya caducada, no cuenta como vigente.")] },
];
export const ADMIN_QUEUE = [
  { kind: "proposal", name: "Obrador Nuevo Ejemplo", type: "bakery", state: "pending", age: 1 },
  { kind: "review", name: "Heladería Ficticia", type: "icecream", state: "review_due", age: 12 },
  { kind: "report", name: "Bistró Demo Plaça", type: "restaurant", state: "cross", age: 3 },
  { kind: "proposal", name: "Pizza Piloto Sur", type: "pizzeria", state: "pending", age: 5 },
  { kind: "review", name: "Trattoria Muestra", type: "pizzeria", state: "expiring", age: 0 },
];
