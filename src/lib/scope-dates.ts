// Scope of the analysis, shared by the server (screening, triage, refresh) and the
// interface (the notice shown on every page). Change the dates here only.
// Assemblée nationale texts discussed and/or amended between these dates are in scope.

export const SCOPE_FROM = "2025-09-01";
export const SCOPE_TO = "2026-11-30";

/** Human-readable scope, in the same wording as the on-screen notice (start date only). */
export const SCOPE_LABEL = { en: "from 1 September 2025 onwards", fr: "\u00e0 partir du 1er septembre 2025" } as const;

// EU procedures: legislation approved, passed or under discussion in the EU between these dates.
export const EU_FROM = "2024-08-01";
export const EU_TO = "2026-11-30";
