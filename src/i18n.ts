import { useSyncExternalStore } from "react";

export type Lang = "es" | "ca" | "en" | "fr";
export const LANGS: { code: Lang; name: string }[] = [
  { code: "es", name: "Español" },
  { code: "ca", name: "Català" },
  { code: "en", name: "English" },
  { code: "fr", name: "Français" },
];

const es = {
  "title": "SafeBite · Restaurantes sin gluten",
  "app.subtitle": "Restaurantes sin gluten",
  "lang.label": "Idioma",
  "add": "+ Proponer",
  "disclaimer": "Información orientativa. Confirma siempre con el restaurante antes de comer.",
  "nearMe": "📍 Cerca de mí",
  "searchHere": "🔍 Buscar en esta zona",
  "searchPlaceholder": "Buscar nombre, cocina, ciudad…",
  "filter.all": "Todos",
  "filter.protocol": "Protocolo+",
  "filter.gf100": "100% sin gluten",
  "copyList": "📋 Copiar lista ({n})",
  "verified": "✔ Verificados",
  "status.start": "Pulsa «Cerca de mí» para empezar.",
  "status.searching": "Buscando restaurantes sin gluten en {km} km…",
  "status.found": "Resultados: {n} en {km} km (datos de OpenStreetMap).",
  "status.none": "OpenStreetMap no tiene ningún local sin gluten marcado en 30 km. Es falta de datos, no un error: puedes proponer uno con «+ Proponer».",
  "status.error": "Error al consultar OpenStreetMap: {detail}",
  "status.copied": "Lista copiada ({n}). Pégala en una hoja de cálculo o en un mensaje.",
  "status.noGeo": "Tu navegador no permite geolocalización.",
  "status.locating": "Obteniendo tu ubicación…",
  "status.geoFail": "No pude obtener tu ubicación. Mueve el mapa y usa «Buscar en esta zona».",
  "list.noResults": "Sin resultados con estos filtros.",
  "empty.title": "Encuentra restaurantes sin gluten cerca de ti.",
  "empty.text": "Usa tu ubicación o mueve el mapa a otra ciudad y pulsa «Buscar en esta zona».",
  "card.source": "Fuente: {s}",
  "card.proof": "ver prueba",
  "noAddress": "Dirección no disponible",
  "level.1.label": "Opciones sin gluten",
  "level.1.desc": "Tiene platos sin gluten, sin garantía de contaminación cruzada.",
  "level.2.label": "Con protocolo",
  "level.2.desc": "Utensilios y zona separados para pedidos sin gluten.",
  "level.3.label": "100% sin gluten",
  "level.3.desc": "Toda la cocina está libre de gluten.",
  "source.osm": "OpenStreetMap (sin verificar)",
  "source.curated": "Comprobado por SafeBite",
  "source.user": "Propuesto por un usuario (sin verificar)",
  "update.text": "Hay una versión nueva de SafeBite.",
  "update.btn": "Actualizar",
  "export.title": "Copia la lista",
  "close": "Cerrar",
  "form.title": "Proponer restaurante",
  "form.name": "Nombre",
  "form.city": "Ciudad",
  "form.address": "Dirección",
  "form.cuisine": "Tipo de cocina",
  "form.lat": "Latitud",
  "form.lng": "Longitud",
  "form.proof": "Enlace a la prueba (web, carta o Instagram del local)",
  "form.notes": "¿Qué te consta? (cocina separada, freidora, etc.)",
  "form.cancel": "Cancelar",
  "form.submit": "Añadir",
  "csv.header": "Nombre|Dirección|Ciudad|Nivel|Fuente|Enlace|Coordenadas",
  "err.timeout": "{host}: sin respuesta en {s}s",
  "err.invalid": "{host}: respuesta no válida (servidor saturado o bloqueado)",
  "err.empty": "respuesta vacía",
  "err.all": "Ningún servidor de OpenStreetMap respondió:\n{errs}\nPrueba de nuevo en un momento.",
};
export type Key = keyof typeof es;

const ca: Record<Key, string> = {
  "title": "SafeBite · Restaurants sense gluten",
  "app.subtitle": "Restaurants sense gluten",
  "lang.label": "Idioma",
  "add": "+ Proposar",
  "disclaimer": "Informació orientativa. Confirma sempre amb el restaurant abans de menjar.",
  "nearMe": "📍 A prop meu",
  "searchHere": "🔍 Cercar en aquesta zona",
  "searchPlaceholder": "Cerca nom, cuina, ciutat…",
  "filter.all": "Tots",
  "filter.protocol": "Protocol+",
  "filter.gf100": "100% sense gluten",
  "copyList": "📋 Copiar llista ({n})",
  "verified": "✔ Verificats",
  "status.start": "Prem «A prop meu» per començar.",
  "status.searching": "Cercant restaurants sense gluten en {km} km…",
  "status.found": "Resultats: {n} en {km} km (dades d'OpenStreetMap).",
  "status.none": "OpenStreetMap no té cap local sense gluten marcat en 30 km. És falta de dades, no un error: pots proposar-ne un amb «+ Proposar».",
  "status.error": "Error en consultar OpenStreetMap: {detail}",
  "status.copied": "Llista copiada ({n}). Enganxa-la en un full de càlcul o en un missatge.",
  "status.noGeo": "El teu navegador no permet la geolocalització.",
  "status.locating": "Obtenint la teva ubicació…",
  "status.geoFail": "No he pogut obtenir la teva ubicació. Mou el mapa i fes servir «Cercar en aquesta zona».",
  "list.noResults": "Sense resultats amb aquests filtres.",
  "empty.title": "Troba restaurants sense gluten a prop teu.",
  "empty.text": "Fes servir la teva ubicació o mou el mapa a una altra ciutat i prem «Cercar en aquesta zona».",
  "card.source": "Font: {s}",
  "card.proof": "veure prova",
  "noAddress": "Adreça no disponible",
  "level.1.label": "Opcions sense gluten",
  "level.1.desc": "Té plats sense gluten, sense garantia de contaminació creuada.",
  "level.2.label": "Amb protocol",
  "level.2.desc": "Estris i zona separats per a comandes sense gluten.",
  "level.3.label": "100% sense gluten",
  "level.3.desc": "Tota la cuina està lliure de gluten.",
  "source.osm": "OpenStreetMap (sense verificar)",
  "source.curated": "Comprovat per SafeBite",
  "source.user": "Proposat per un usuari (sense verificar)",
  "update.text": "Hi ha una versió nova de SafeBite.",
  "update.btn": "Actualitzar",
  "export.title": "Copia la llista",
  "close": "Tancar",
  "form.title": "Proposar restaurant",
  "form.name": "Nom",
  "form.city": "Ciutat",
  "form.address": "Adreça",
  "form.cuisine": "Tipus de cuina",
  "form.lat": "Latitud",
  "form.lng": "Longitud",
  "form.proof": "Enllaç a la prova (web, carta o Instagram del local)",
  "form.notes": "Què en saps? (cuina separada, fregidora, etc.)",
  "form.cancel": "Cancel·lar",
  "form.submit": "Afegir",
  "csv.header": "Nom|Adreça|Ciutat|Nivell|Font|Enllaç|Coordenades",
  "err.timeout": "{host}: sense resposta en {s}s",
  "err.invalid": "{host}: resposta no vàlida (servidor saturat o bloquejat)",
  "err.empty": "resposta buida",
  "err.all": "Cap servidor d'OpenStreetMap ha respost:\n{errs}\nTorna-ho a provar d'aquí una estona.",
};

const en: Record<Key, string> = {
  "title": "SafeBite · Gluten-free restaurants",
  "app.subtitle": "Gluten-free restaurants",
  "lang.label": "Language",
  "add": "+ Suggest",
  "disclaimer": "For guidance only. Always confirm with the restaurant before eating.",
  "nearMe": "📍 Near me",
  "searchHere": "🔍 Search this area",
  "searchPlaceholder": "Search name, cuisine, city…",
  "filter.all": "All",
  "filter.protocol": "Protocol+",
  "filter.gf100": "100% gluten-free",
  "copyList": "📋 Copy list ({n})",
  "verified": "✔ Verified",
  "status.start": "Tap “Near me” to get started.",
  "status.searching": "Searching for gluten-free restaurants within {km} km…",
  "status.found": "Results: {n} within {km} km (OpenStreetMap data).",
  "status.none": "OpenStreetMap has no gluten-free places tagged within 30 km. That means missing data, not an error: you can suggest one with “+ Suggest”.",
  "status.error": "Error querying OpenStreetMap: {detail}",
  "status.copied": "List copied ({n}). Paste it into a spreadsheet or a message.",
  "status.noGeo": "Your browser doesn't support geolocation.",
  "status.locating": "Getting your location…",
  "status.geoFail": "Couldn't get your location. Move the map and use “Search this area”.",
  "list.noResults": "No results with these filters.",
  "empty.title": "Find gluten-free restaurants near you.",
  "empty.text": "Use your location, or move the map to another city and tap “Search this area”.",
  "card.source": "Source: {s}",
  "card.proof": "see proof",
  "noAddress": "Address not available",
  "level.1.label": "Gluten-free options",
  "level.1.desc": "Has gluten-free dishes, with no guarantee against cross-contact.",
  "level.2.label": "With protocol",
  "level.2.desc": "Separate utensils and area for gluten-free orders.",
  "level.3.label": "100% gluten-free",
  "level.3.desc": "The whole kitchen is gluten-free.",
  "source.osm": "OpenStreetMap (unverified)",
  "source.curated": "Checked by SafeBite",
  "source.user": "Suggested by a user (unverified)",
  "update.text": "A new version of SafeBite is available.",
  "update.btn": "Update",
  "export.title": "Copy the list",
  "close": "Close",
  "form.title": "Suggest a restaurant",
  "form.name": "Name",
  "form.city": "City",
  "form.address": "Address",
  "form.cuisine": "Type of cuisine",
  "form.lat": "Latitude",
  "form.lng": "Longitude",
  "form.proof": "Link to proof (the venue's website, menu or Instagram)",
  "form.notes": "What do you know? (separate kitchen, fryer, etc.)",
  "form.cancel": "Cancel",
  "form.submit": "Add",
  "csv.header": "Name|Address|City|Level|Source|Link|Coordinates",
  "err.timeout": "{host}: no response in {s}s",
  "err.invalid": "{host}: invalid response (server overloaded or blocked)",
  "err.empty": "empty response",
  "err.all": "No OpenStreetMap server responded:\n{errs}\nPlease try again in a moment.",
};

const fr: Record<Key, string> = {
  "title": "SafeBite · Restaurants sans gluten",
  "app.subtitle": "Restaurants sans gluten",
  "lang.label": "Langue",
  "add": "+ Proposer",
  "disclaimer": "Information indicative. Confirmez toujours auprès du restaurant avant de manger.",
  "nearMe": "📍 Près de moi",
  "searchHere": "🔍 Chercher dans cette zone",
  "searchPlaceholder": "Chercher nom, cuisine, ville…",
  "filter.all": "Tous",
  "filter.protocol": "Protocole+",
  "filter.gf100": "100 % sans gluten",
  "copyList": "📋 Copier la liste ({n})",
  "verified": "✔ Vérifiés",
  "status.start": "Appuyez sur « Près de moi » pour commencer.",
  "status.searching": "Recherche de restaurants sans gluten dans un rayon de {km} km…",
  "status.found": "Résultats : {n} dans un rayon de {km} km (données OpenStreetMap).",
  "status.none": "OpenStreetMap n'a aucun établissement sans gluten référencé dans un rayon de 30 km. C'est un manque de données, pas une erreur : vous pouvez en proposer un avec « + Proposer ».",
  "status.error": "Erreur lors de la consultation d'OpenStreetMap : {detail}",
  "status.copied": "Liste copiée ({n}). Collez-la dans un tableur ou un message.",
  "status.noGeo": "Votre navigateur ne prend pas en charge la géolocalisation.",
  "status.locating": "Récupération de votre position…",
  "status.geoFail": "Impossible d'obtenir votre position. Déplacez la carte et utilisez « Chercher dans cette zone ».",
  "list.noResults": "Aucun résultat avec ces filtres.",
  "empty.title": "Trouvez des restaurants sans gluten près de chez vous.",
  "empty.text": "Utilisez votre position ou déplacez la carte vers une autre ville et appuyez sur « Chercher dans cette zone ».",
  "card.source": "Source : {s}",
  "card.proof": "voir la preuve",
  "noAddress": "Adresse non disponible",
  "level.1.label": "Options sans gluten",
  "level.1.desc": "Propose des plats sans gluten, sans garantie contre la contamination croisée.",
  "level.2.label": "Avec protocole",
  "level.2.desc": "Ustensiles et zone séparés pour les commandes sans gluten.",
  "level.3.label": "100 % sans gluten",
  "level.3.desc": "Toute la cuisine est sans gluten.",
  "source.osm": "OpenStreetMap (non vérifié)",
  "source.curated": "Vérifié par SafeBite",
  "source.user": "Proposé par un utilisateur (non vérifié)",
  "update.text": "Une nouvelle version de SafeBite est disponible.",
  "update.btn": "Mettre à jour",
  "export.title": "Copier la liste",
  "close": "Fermer",
  "form.title": "Proposer un restaurant",
  "form.name": "Nom",
  "form.city": "Ville",
  "form.address": "Adresse",
  "form.cuisine": "Type de cuisine",
  "form.lat": "Latitude",
  "form.lng": "Longitude",
  "form.proof": "Lien vers la preuve (site, carte ou Instagram de l'établissement)",
  "form.notes": "Que savez-vous ? (cuisine séparée, friteuse, etc.)",
  "form.cancel": "Annuler",
  "form.submit": "Ajouter",
  "csv.header": "Nom|Adresse|Ville|Niveau|Source|Lien|Coordonnées",
  "err.timeout": "{host} : pas de réponse en {s} s",
  "err.invalid": "{host} : réponse invalide (serveur saturé ou bloqué)",
  "err.empty": "réponse vide",
  "err.all": "Aucun serveur OpenStreetMap n'a répondu :\n{errs}\nRéessayez dans un instant.",
};

const DICT: Record<Lang, Record<Key, string>> = { es, ca, en, fr };
export type Vars = Record<string, string | number>;

const STORAGE_KEY = "safebite:lang";

function detect(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as Lang | null;
    if (saved && saved in DICT) return saved;
  } catch { /* sin almacenamiento */ }
  for (const l of navigator.languages ?? [navigator.language]) {
    const code = l.slice(0, 2).toLowerCase();
    if (code in DICT) return code as Lang;
  }
  return "en";
}

let current: Lang = detect();
const listeners = new Set<() => void>();

export function t(key: Key, vars?: Vars): string {
  let s = DICT[current][key] ?? es[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

function apply() {
  document.documentElement.lang = current;
  document.title = t("title");
}
apply();

export function setLang(l: Lang) {
  current = l;
  try { localStorage.setItem(STORAGE_KEY, l); } catch { /* ignorar */ }
  apply();
  listeners.forEach(f => f());
}

export function useLang(): Lang {
  return useSyncExternalStore(
    cb => { listeners.add(cb); return () => listeners.delete(cb); },
    () => current,
  );
}
