// Interface language: French only.

import { FR } from "./fr";

export type Lang = "fr" | "en";
export const DEFAULT_LANG: Lang = "fr";
export const LANG_COOKIE = "sl_lang";

export function asLang(v: unknown): Lang {
  return DEFAULT_LANG;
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
    "/": "Tableau de bord",
    "/search": "Recherche",
    "/review": "Relecture constitutionnelle",
    "/constitution": "Référence constitutionnelle",
    "/compare": "Comparaison des versions",
    "/reports": "Rapports",
  },
};

export const BRAND_TAGLINE: Record<Lang, string> = {
  fr: "Intelligence constitutionnelle parlementaire",
  en: "Intelligence constitutionnelle parlementaire",
};

export const LATER_LABEL: Record<Lang, { heading: string; items: string[] }> = {
  fr: { heading: "Phases ultérieures", items: ["Droit comparé (UE · CA · AU)"] },
  en: { heading: "Phases ultérieures", items: ["Droit comparé (UE · CA · AU)"] },
};

/** The interface text. French only: the English source string maps to its French wording. */
export function t(lang: Lang, en: string): string {
  return FR[en] ?? en;
}
