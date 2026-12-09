// Interface language. French is the main language; English is available from the switch.
// The choice is a cookie (not personal data). Text is translated here, one dictionary per language.

import { FR } from "./fr";

export type Lang = "fr" | "en";
export const DEFAULT_LANG: Lang = "fr";
export const LANG_COOKIE = "sl_lang";

export function asLang(v: unknown): Lang {
  return v === "en" ? "en" : DEFAULT_LANG;
}

export const NAV_LABELS: Record<Lang, Record<string, string>> = {
  fr: {
    "/": "Tableau de bord",
    "/search": "Recherche",
    "/review": "Relecture constitutionnelle",
    "/constitution": "Référence constitutionnelle",
    "/compare": "Comparaison des versions",
    "/reports": "Rapports",
  },
  en: {
    "/": "Dashboard",
    "/search": "Search",
    "/review": "Constitutional review",
    "/constitution": "Constitutional reference",
    "/compare": "Version comparison",
    "/reports": "Reports",
  },
};

export const BRAND_TAGLINE: Record<Lang, string> = {
  fr: "Intelligence constitutionnelle parlementaire",
  en: "Parliamentary constitutional intelligence",
};

export const LATER_LABEL: Record<Lang, { heading: string; items: string[] }> = {
  fr: { heading: "Phases ultérieures", items: ["Droit comparé (UE · CA · AU)"] },
  en: { heading: "Later phases", items: ["Comparative law (EU · CA · AU)"] },
};

/** The text in the visitor's language. The English text is the key; French comes from FR. */
export function t(lang: Lang, en: string): string {
  return lang === "fr" ? (FR[en] ?? en) : en;
}
