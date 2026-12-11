// Funciones PURAS del prototipo (sin DOM, sin red): contadores, presupuesto, redacción de URLs, matriz de términos.
// Se prueban en lib.test.js. Nada de aquí habla con Google.

export const CITIES = {
  tarragona: { name: "Tarragona", lat: 41.1189, lng: 1.2445, zoom: 14 },
  reus: { name: "Reus", lat: 41.1561, lng: 1.1069, zoom: 14 },
  barcelona: { name: "Barcelona", lat: 41.3874, lng: 2.1686, zoom: 13 },
};

/** Términos pedidos para la prueba de descubrimiento (tal cual). */
export const TERMS = ["gluten", "sin gluten", "sense gluten", "gluten free", "celíaco", "celíac", "celiac", "contaminación cruzada"];
/** Combinaciones EXPERIMENTALES: la documentación solo describe `query` como una cadena. Se prueban para ver qué hace el servicio. */
export const COMBOS = ["gluten celiac", "gluten OR celiac", "gluten|celiac"];

/** Términos extra (catalán / inglés) para la prueba de idiomas; opcionales para no gastar presupuesto sin querer. */
export const EXTRA_TERMS = ["contaminació creuada", "cross contamination"];
export const TERM_LANG = { "gluten": "es·ca·en", "sin gluten": "es", "sense gluten": "ca", "gluten free": "en", "celíaco": "es", "celíac": "ca", "celiac": "en", "contaminación cruzada": "es", "contaminació creuada": "ca", "cross contamination": "en" };

export const RESULT_COUNTS = [5, 10, 20];

/** «lat,lng|lat,lng» (formato del atributo location-restriction). Devuelve null si faltan datos. */
export function boundsAttr(b) {
  if (!b || ![b.south, b.west, b.north, b.east].every(Number.isFinite)) return null;
  const r = n => Math.round(n * 1e5) / 1e5;
  return `${r(b.south)},${r(b.west)}|${r(b.north)},${r(b.east)}`;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Presupuesto de la prueba: tope DURO en el cliente. No sustituye a las cuotas de Google Cloud (ver README), solo evita sustos.
// ---------------------------------------------------------------------------------------------------------------------------
export class Budget {
  constructor(max) { this.max = Math.max(0, Math.floor(max)); this.spent = 0; this.log = []; }
  get remaining() { return this.max - this.spent; }
  canSpend(n) { return n <= this.remaining; }
  /** Gasta n «unidades de riesgo» (instanciaciones o actualizaciones que PUEDEN generar una petición). Lanza si no caben. */
  spend(n, label) {
    if (!this.canSpend(n)) throw new Error(`Presupuesto agotado: «${label}» necesita ${n}, quedan ${this.remaining} de ${this.max}.`);
    this.spent += n; this.log.push({ label, n });
  }
  raise(newMax) { if (newMax > this.max) this.max = Math.floor(newMax); }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Diagnóstico. Distingue TRES niveles que NO son lo mismo:
//   1. instantiations: elementos gmp-* que NUESTRA página crea (los vemos en el DOM público).
//   2. updates: cambios de atributos/propiedades que NUESTRA página hace sobre elementos existentes (query, text-query, place…).
//   3. net: peticiones de red que el NAVEGADOR registra hacia hosts de Google (Performance API; solo host+ruta, nunca la clave).
// Lo que Google FACTURA realmente solo se ve en Cloud Billing (informe por SKU). Aquí nunca se afirma «esto se ha facturado».
// ---------------------------------------------------------------------------------------------------------------------------
export function classifyUrl(raw) {
  let u;
  try { u = new URL(raw, "https://x.invalid"); } catch { return null; }
  const h = u.hostname, p = u.pathname;
  const g = /(^|\.)(googleapis\.com|gstatic\.com|googleusercontent\.com|google\.com|ggpht\.com)$/.test(h);
  if (!g && h !== "mock.invalid") return null; // mock.invalid: solo el modo simulado
  let kind = "other";
  if (/googleusercontent\.com|ggpht\.com/.test(h) || /\/media\b|\/photo/.test(p)) kind = "photo";
  else if (/\/maps\/api\/js/.test(p) && !/\/(Search|Place|Autocomplete)/i.test(p)) kind = "maps-js";
  else if (/places|\$rpc|Place|Autocomplete|Search|PlaceDetails/i.test(h + p)) kind = "places-ui";
  else if (/\/vt\b|\/kh\b|tile/i.test(p) || /^mt\d/.test(h)) kind = "tiles";
  return { host: h, path: p, kind };
}

export class Diagnostics {
  constructor() { this.reset(); }
  reset() {
    this.inst = {}; this.children = {}; this.updates = []; this.loads = 0; this.errors = 0; this.net = {}; this.netList = []; this.events = [];
    this.actions = [];
  }
  /** `child`=true: elemento de contenido dentro de un componente (gmp-place-name…): NO es la unidad de facturación y no suma en `instTotal`. */
  instantiate(tag, child = false) { const o = child ? this.children : this.inst; o[tag] = (o[tag] || 0) + 1; }
  update(tag, what, value) { this.updates.push({ tag, what, value: String(value ?? "").slice(0, 60) }); }
  load() { this.loads++; }
  error(msg) { this.errors++; this.events.push({ t: "error", msg: String(msg).slice(0, 120) }); }
  recordNet(rawUrl) {
    const c = classifyUrl(rawUrl);
    if (!c) return false;
    this.net[c.kind] = (this.net[c.kind] || 0) + 1;
    this.netList.push({ host: c.host, path: c.path.slice(0, 80), kind: c.kind });
    return true;
  }
  /** Foto del estado actual (para calcular deltas por acción). */
  snapshot() {
    return {
      inst: { ...this.inst }, children: Object.values(this.children).reduce((a, b) => a + b, 0), instTotal: Object.values(this.inst).reduce((a, b) => a + b, 0),
      updates: this.updates.length, loads: this.loads, errors: this.errors, net: { ...this.net },
      netTotal: Object.values(this.net).reduce((a, b) => a + b, 0),
    };
  }
  static delta(a, b) {
    const kinds = new Set([...Object.keys(a.net), ...Object.keys(b.net)]);
    const net = {};
    for (const k of kinds) { const d = (b.net[k] || 0) - (a.net[k] || 0); if (d) net[k] = d; }
    return {
      children: b.children - a.children, inst: b.instTotal - a.instTotal, updates: b.updates - a.updates, loads: b.loads - a.loads,
      errors: b.errors - a.errors, net, netTotal: b.netTotal - a.netTotal,
    };
  }
  recordAction(name, d, note = "") { this.actions.push({ name, ...d, note }); }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Experimento de términos: matriz lugares × términos con el recuento que devuelve searchReviewsCount (puede ser undefined).
// ---------------------------------------------------------------------------------------------------------------------------
export const isCount = v => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Estados posibles de una celda: número, "n/d" (la propiedad no existe o no devolvió número), o "—" (no probado). */
export function cellText(v) { return v === undefined ? "—" : isCount(v) ? String(v) : "n/d"; }

/** Resume la matriz {placeId: {term: count}} → lugares con alguna coincidencia / sin ninguna / sin dato. */
export function summarizeMatrix(matrix, terms) {
  const withMatch = [], without = [], unknown = [];
  for (const [id, row] of Object.entries(matrix)) {
    const vals = terms.map(t => row[t]).filter(v => v !== undefined);
    if (!vals.length || !vals.some(isCount)) { unknown.push(id); continue; }
    (vals.some(v => isCount(v) && v > 0) ? withMatch : without).push(id);
  }
  return { withMatch, without, unknown };
}

/** ¿El término combinado se comporta como una unión? Devuelve {union, sum, combo, verdict}. Es solo una pista. */
export function compareCombo(row, parts, combo) {
  const vals = parts.map(t => row[t]);
  const c = row[combo];
  if (!vals.every(isCount) || !isCount(c)) return { verdict: "n/d" };
  const max = Math.max(...vals), sum = vals.reduce((a, b) => a + b, 0);
  const verdict = c >= max && c <= sum ? "compatible con unión" : c < max ? "más restrictivo que una parte (¿AND?)" : "mayor que la suma (¿otra semántica?)";
  return { max, sum, combo: c, verdict };
}

/** Eventos de riesgo previstos del experimento de términos (cada instanciación = 1; cada cambio de query = 1 si Google lo factura). */
export function estimateTermExperiment({ places, terms, combos }) {
  const inst = 1 + places;                         // 1 búsqueda + 1 Advanced Place Details por local
  const updates = places * (terms + combos);       // cada cambio de `query`
  return { instantiations: inst, updates, worstCase: inst + updates, bestCase: inst };
}

/** Solapamiento entre dos listas de ids (Jaccard 0..1). */
export function overlap(a, b) {
  const A = new Set(a), B = new Set(b);
  if (!A.size && !B.size) return 1;
  let i = 0; for (const x of A) if (B.has(x)) i++;
  return i / (A.size + B.size - i);
}

/** Nunca se imprime ni guarda la clave. Sustituye cualquier cosa parecida a una clave de Google por «***». */
export function redact(text) { return String(text ?? "").replace(/AIza[0-9A-Za-z_-]{20,}/g, "***").replace(/([?&](?:key|token)=)[^&\s"']+/gi, "$1***"); }

export function toCSV(rows) {
  if (!rows.length) return "";
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const esc = v => { const s = redact(typeof v === "object" && v ? JSON.stringify(v) : String(v ?? "")); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(","), ...rows.map(r => cols.map(c => esc(r[c])).join(","))].join("\n");
}

/** Datos de PRUEBA de verificación SafeBite (nunca reales). Se guardan solo en el navegador de quien prueba. */
export const TEST_LEVELS = [
  { level: "verified", label: "Verificado (DATO DE PRUEBA)", note: "Ejemplo ficticio de verificación presencial." },
  { level: "reported", label: "Con aviso (DATO DE PRUEBA)", note: "Ejemplo ficticio de incidente de contaminación cruzada." },
  { level: "unverified", label: "Sin verificar (DATO DE PRUEBA)", note: "Ejemplo ficticio: solo menciones en reseñas." },
];
export function seedVerified(placeIds, now = Date.now()) {
  const out = {};
  placeIds.slice(0, TEST_LEVELS.length).forEach((id, i) => { out[id] = { ...TEST_LEVELS[i], test: true, ts: now }; });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Escaneo automático: recuentos por local → coincidencias / sin coincidencias / sin dato, filtro y orden.
// Son operaciones sobre ids y números de ESTA sesión. No se guarda nada. El uso comercial de estos recuentos está pendiente de la
// respuesta de Google (docs/consulta-google-support.md): aquí solo se comprueba si es técnicamente posible con API documentada.
// ---------------------------------------------------------------------------------------------------------------------------
export function splitByCount(ids, counts) {
  const match = [], none = [], unknown = [];
  for (const id of ids) { const c = counts[id]; (!isCount(c) ? unknown : c > 0 ? match : none).push(id); }
  return { match, none, unknown };
}
/** Solo locales con coincidencias, de más a menos; empates en el orden original (estable). */
export function rankByCount(ids, counts) {
  return ids.map((id, i) => ({ id, i, c: counts[id] })).filter(x => isCount(x.c) && x.c > 0).sort((a, b) => b.c - a.c || a.i - b.i).map(x => x.id);
}
/** Locales de la consulta A (genérica) con coincidencias que la consulta B («restaurantes <término>») NO devolvió. */
export function hiddenCandidates(aIds, counts, bIds) {
  const B = new Set(bIds || []);
  return aIds.filter(id => isCount(counts[id]) && counts[id] > 0 && !B.has(id));
}
/** Compara lo que cuenta la página con lo que dice Cloud Billing (SKU Places UI Kit (Advanced)). No afirma nada si no hay cifra. */
export function reconcile({ inst, updates, billed }) {
  if (billed === null || billed === undefined || billed === "" || !Number.isFinite(Number(billed))) return { verdict: "pendiente: introduce la cifra de Cloud Billing" };
  const b = Number(billed);
  if (b === inst) return { verdict: "coincide con las instanciaciones (hipótesis (a)); cambios de atributos no facturados" };
  if (b === inst + updates) return { verdict: "coincide con instanciaciones + actualizaciones (hipótesis (b))" };
  if (b < inst) return { verdict: "menor que las instanciaciones: ¿tope gratuito/crédito, retraso del informe u otro SKU?" };
  return { verdict: "no coincide con ninguna hipótesis simple: revisa el retraso del informe, otras pruebas en el proyecto o eventos de otro tipo" };
}
