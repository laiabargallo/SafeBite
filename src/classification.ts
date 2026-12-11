// Modelo de clasificación de SafeBite. Código puro (sin DOM ni red) para poder probarlo.
//
// Dos conceptos INDEPENDIENTES:
//   1) Claim (tipo de establecimiento): lo que se DECLARA del local. 0 sin información · 1 opciones · 2 protocolo · 3 100% sin gluten.
//   2) Trust (origen y estado de la información): de dónde sale y si alguien lo ha comprobado.
//
// Reglas que este módulo garantiza (y que cubren los tests):
//   · Google (reseñas, nombre del local o simple aparición en resultados) NUNCA produce un claim ni una verificación.
//   · Una verificación exige fuente "safebite" Y una evidencia registrada (fecha + nota). Un simple `verified = true` antiguo no basta.
//   · Una señal nueva de Google sobre un local verificado NO lo degrada ni lo mejora solos: añade un aviso de precaución.

/** 0 = sin información suficiente · 1 = opciones sin gluten · 2 = protocolo declarado · 3 = 100% sin gluten declarado */
export type SafetyLevel = 0 | 1 | 2 | 3;
export type SourceKind = "google" | "osm" | "community" | "venue" | "safebite";
export type Trust = "verified" | "declared" | "reviews" | "insufficient";

/** Verificación VIGENTE de SafeBite. Una caducada o pendiente de nueva revisión no es una Verification: ver Classified.expired / inReview. */
export interface Verification { at: string; note: string; status?: "verified" }

/** Fuentes que pueden DECLARAR un nivel (Google no está entre ellas). */
const DECLARING: SourceKind[] = ["osm", "community", "venue"];

/** Verificación válida solo con fecha y nota; si falta cualquiera de las dos, no hay verificación. */
export function verificationOf(row: { verified?: boolean | null; verified_at?: string | null; verification_note?: string | null }): Verification | undefined {
  const at = row.verified_at?.trim(), note = row.verification_note?.trim();
  return row.verified === true && at && note ? { at, note } : undefined;
}

export interface Classified {
  level: SafetyLevel;
  sources: SourceKind[];
  verification?: Verification;
  /** Última verificación, ya caducada: se conserva como historial pero NO cuenta como verificación vigente. */
  expired?: { at: string };
  /** Un moderador pidió una nueva revisión: la comprobación anterior es historial y NO cuenta como vigente. */
  inReview?: { at: string };
}

export function trustOf(r: Classified): Trust {
  if (r.verification && r.sources.includes("safebite")) return "verified";
  if (r.level > 0 && r.sources.some(s => DECLARING.includes(s))) return "declared";
  return "insufficient";
}

// ---------------------------------------------------------------- reseñas de Google

export type CautionReason = "cross" | "reaction" | "guarantee" | "served" | "unavailable" | "problem";
export interface ReviewAnalysis { mentionsGluten: boolean; caution: CautionReason[] }

// Cualquier palabra que contenga alguna de estas raíces (varios idiomas). Se usa también para resaltar.
export const GLUTEN_RE = /([^\s,.;:!?()"]*(?:gluten|glutin|glúten|c[eœé]l[ií][aá]c|c[eœé]liaq|coeliac|zöliakie|zoliakie|celiachi)[^\s,.;:!?()"]*)/gi;
export const mentionsGluten = (s: string) => new RegExp(GLUTEN_RE.source, "i").test(s);

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’`´]/g, "'");

const CROSS = /contaminaci(?:on|o) (?:cruzada|creuada)|cross[- ]?(?:contamination|contact)|contamination croisee|contaminazione crociata|kreuzkontamination/;
const GUARANTEE = /\bno\s+(?:\w+\s+){0,3}(?:garanti\w*|garanteix\w*|assegur\w*)|(?:can ?not|can't|couldn't|could not|unable to|wouldn't|would not|won't|didn't|did not)\s+(?:\w+\s+){0,2}(?:guarantee|promise|assure)|ne\s+(?:peuvent|pouvaient|peut)\s+pas\s+garantir/;
const REACTION = /\b(?:me|nos|em|ens)\s+(?:sento|senti|sentimos|sentia|puse|pusimos|va\s+sentar|van\s+sentar)\s+(?:muy\s+|molt\s+|super\s+)?(?:fatal|mal\w*|horrible|enferm\w*)|\benferm(?!edad|edat)\w*|\bintoxic\w*|\breaccion\w*|\breaccio\b|\b(?:got|made me|made us|felt|was|were)\s+(?:very\s+|so\s+)?(?:sick|ill)\b|\bglutened\b|allergic reaction|\bmalade\b|\bmalalt\w*|reaction allergique/;
const SERVED = /\b(?:nos|me|le|em|ens)\s+(?:pusieron|trajeron|sirvieron|dieron|pose|van\s+(?:posar|servir|portar|donar))\s+(?:\w+\s+){0,2}(?:normal|con gluten|amb gluten|regular)\b|\b(?:served|brought|gave)\s+(?:us|me)\s+(?:\w+\s+){0,3}(?:with gluten|regular|normal)\b|\bm'ont\s+(?:servi|apporte)\s+(?:\w+\s+){0,2}(?:normal|avec du gluten)/;
const UNAVAILABLE = /\b(?:no|ni)\s+(?:\w+\s+){0,3}?(?:tiene|tienen|tenen|tenim|hay|hi\s+ha|ofrece|ofrecen|ofereixen|dispone|disponen|opcion|opciones|opcions|carta|menu|apto|aptos|have|offer|serve)\b[^.!?]{0,30}(?:gluten|celiac)|(?:gluten|celiac)[^.!?]{0,25}\b(?:no (?:hay|tienen|tiene|disponen|ofrecen)|sin opci)|\bno (?:es|son|era|eran) (?:apto|aptos|seguro|segura)|not (?:safe|suitable)|no gluten[- ]free|(?:don't|doesn't|do not|does not|didn't) (?:have|offer)\b[^.!?]{0,30}gluten|\bpas de (?:gluten|sans gluten)|ne proposent pas|sans option/;
const PROBLEM = /\bproblem\w*/;
// "ningún problema", "sin reacciones", "no me sentó mal"…: la negación justo antes anula el aviso.
const NEGATION_BEFORE = /\b(?:no|ni|sin|sense|ningun\w*|ninguna|nunca|jamas|never|without|sans|cap|nada)\b[^.!?]{0,22}$/;

function hit(re: RegExp, n: string, skipNegated: boolean): boolean {
  const g = new RegExp(re.source, "g");
  for (const m of n.matchAll(g)) {
    if (!skipNegated || !NEGATION_BEFORE.test(n.slice(0, m.index))) return true;
  }
  return false;
}

/** Analiza SOLO el texto de una reseña. La valoración en estrellas no interviene. */
export function analyzeReview(text: string): ReviewAnalysis {
  const n = norm(text);
  const glutenWord = mentionsGluten(text);
  const caution: CautionReason[] = [];
  if (hit(CROSS, n, false)) caution.push("cross");
  if (hit(GUARANTEE, n, false)) caution.push("guarantee");
  if (hit(REACTION, n, true)) caution.push("reaction");
  if (hit(SERVED, n, false)) caution.push("served");
  if (glutenWord && hit(UNAVAILABLE, n, false)) caution.push("unavailable");
  if (glutenWord && hit(PROBLEM, n, true)) caution.push("problem");
  return { mentionsGluten: glutenWord, caution };
}

export interface GoogleEvidence {
  analyzed: number; // reseñas realmente analizadas (Google solo devuelve unas pocas por sitio)
  mentions: number; // reseñas que hablan de gluten o celiaquía (a favor o en contra)
  cautions: number; // reseñas con posible contaminación cruzada, reacción o falta de opciones
}

export function summarizeReviews(reviews: { text: string }[]): GoogleEvidence {
  let mentions = 0, cautions = 0;
  for (const r of reviews) {
    const a = analyzeReview(r.text);
    if (a.mentionsGluten || a.caution.length) mentions++;
    if (a.caution.length) cautions++;
  }
  return { analyzed: reviews.length, mentions, cautions };
}

/** ¿Se enseña este sitio descubierto? Sigue siendo localizable aunque no haya evidencia, pero sin ningún nivel. */
export function acceptCandidate(x: { mentions: number; cautions: number; nameSaysGluten: boolean; viaGlutenQuery: boolean; food: boolean }): boolean {
  return x.mentions > 0 || x.cautions > 0 || x.nameSaysGluten || (x.viaGlutenQuery && x.food);
}

export interface CandidateClass { level: 0; trust: Trust; caution: boolean }
/** Un candidato de Google SIEMPRE tiene nivel 0: ni reseñas ni nombre ni resultados lo suben. */
export function classifyCandidate(ev: GoogleEvidence): CandidateClass {
  return { level: 0, trust: ev.mentions > 0 ? "reviews" : "insufficient", caution: ev.cautions > 0 };
}

export interface Description { level: SafetyLevel; trust: Trust; sources: SourceKind[]; caution: boolean; expiredAt?: string }
/** Un local con registro propio más la señal de Google: la señal añade fuente y, si procede, aviso. Nunca cambia nivel ni verificación. */
export function describe(r: Classified, google?: GoogleEvidence): Description {
  const sources: SourceKind[] = google && !r.sources.includes("google") ? [...r.sources, "google"] : r.sources;
  return { level: r.level, trust: trustOf(r), sources, caution: (google?.cautions ?? 0) > 0, expiredAt: r.verification ? undefined : r.expired?.at };
}

// ---------------------------------------------------------------- filtros y contadores

export type TrustFilter = "all" | Trust;
/** Filtro de Google: con menciones de gluten en reseñas / con Google pero sin menciones visibles. Solo filtra, no clasifica. */
export type GoogleFilter = "all" | "mentions" | "none";
export type GoogleState = "mentions" | "none";
export interface Row { level: SafetyLevel; trust: Trust; google?: GoogleState }
export interface Filters { minLevel: SafetyLevel; trust: TrustFilter; google: GoogleFilter }

/** Estado de Google de un sitio: undefined si Google no ha dicho nada de él. */
export const googleState = (g?: GoogleEvidence): GoogleState | undefined => (g ? (g.mentions > 0 ? "mentions" : "none") : undefined);

export const matchesFilters = (r: Row, f: Filters) =>
  r.level >= f.minLevel && (f.trust === "all" || r.trust === f.trust) && (f.google === "all" || r.google === f.google);

/** Contadores de cada nivel mínimo, respetando los otros filtros. */
export function countByLevel(rows: Row[], f: Filters): Record<SafetyLevel, number> {
  const out: Record<SafetyLevel, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  for (const l of [0, 1, 2, 3] as SafetyLevel[]) out[l] = rows.filter(r => matchesFilters(r, { ...f, minLevel: l })).length;
  return out;
}

/** Contadores de cada filtro de fiabilidad, respetando los otros filtros. */
export function countByTrust(rows: Row[], f: Filters): Record<TrustFilter, number> {
  const out: Record<TrustFilter, number> = { all: 0, verified: 0, declared: 0, reviews: 0, insufficient: 0 };
  for (const k of Object.keys(out) as TrustFilter[]) out[k] = rows.filter(r => matchesFilters(r, { ...f, trust: k })).length;
  return out;
}

/** Contadores del filtro de Google, respetando los otros filtros. */
export function countByGoogle(rows: Row[], f: Filters): Record<GoogleFilter, number> {
  const out: Record<GoogleFilter, number> = { all: 0, mentions: 0, none: 0 };
  for (const k of Object.keys(out) as GoogleFilter[]) out[k] = rows.filter(r => matchesFilters(r, { ...f, google: k })).length;
  return out;
}
