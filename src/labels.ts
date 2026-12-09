import { t, type Key, type Lang } from "./i18n";
import type { Description, SourceKind, Trust, Verification } from "./classification";

/** Texto de fiabilidad: de dónde sale la información y si está verificada. Nunca mezcla declaración con verificación. */
export function trustText(trust: Trust, sources: SourceKind[], verification: Verification | undefined, lang: Lang): string {
  switch (trust) {
    case "verified": {
      const d = verification ? new Date(verification.at) : undefined;
      return t("trust.verified", { date: d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(lang) : "" });
    }
    case "declared":
      return t(sources.includes("venue") ? "trust.declared.venue" : sources.includes("osm") ? "trust.declared.osm" : "trust.declared.community");
    case "reviews": return t("trust.reviews");
    default: return t("trust.insufficient");
  }
}

export const sourcesText = (sources: SourceKind[]) => sources.map(s => t(`source.${s}` as Key)).join(", ");

export const levelLabel = (d: Pick<Description, "level">) => t(`level.${d.level}.label` as Key);
