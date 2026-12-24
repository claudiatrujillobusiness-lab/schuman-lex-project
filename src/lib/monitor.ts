// Constitutionality Monitor: preliminary screening of bills before the French
// Parliament, with an EU cross-check. Data lives in data/monitor/bills.json.
// The EU cross-checks are not yet verified (see the methodology text on the page).
import bills from "../../data/monitor/bills.json";
import senat from "../../data/monitor/senat.json";

export type Rating = "green" | "yellow" | "red" | "grey";

export type SenateStep = { uid: string; date: string | null; chamber: string | null; label: string; adoption: boolean | null; conseil: null | { number: string; year: number | null; decision: string | null; reason: string | null; url: string | null } };
export type SenateTrack = { dossier_uid: string; senat_signet: string | null; senat_url: string | null; dossier_status: string | null; steps: SenateStep[]; fetched_at: string };
export const SENATE_TRACKS = Object.fromEntries((senat.tracks as SenateTrack[]).map((t) => [t.dossier_uid, t])) as Record<string, SenateTrack>;

export type ConstitutionalPoint = { ref: string; topic: string; rating: Rating; note: string };
export type EuLink = { instrument: string; stage: string; relation: string; note: string; verifyAt: string };
export type Source = { label: string; url: string };
export type Bill = {
  id: string;
  /** The Assemblée nationale dossier uid, used to find the Senate track. */
  dossierUid?: string;
  title: string;
  stage: string;
  stageDate: string;
  chamber: string;
  summary: string;
  rating: Rating;
  constitutionalPoints: ConstitutionalPoint[];
  euLinks: EuLink[];
  sources: Source[];
  lastReviewed: string;
};

export const BILLS = bills as Bill[];

export const LABEL: Record<Rating, string> = { green: "Green", yellow: "Yellow", red: "Red", grey: "Grey" };

export const COPY = {
  subtitle: "Each bill before the French Parliament, compared with the Constitution of 4 October 1958 and its constitutional block, then cross-checked against EU legislative work.",
  notice: "Only the Conseil constitutionnel can declare a law unconstitutional. A red light means a conflict the Conseil constitutionnel has already ruled on, or a clear conflict with the constitutional text; it is a screening result, not a ruling. Grey means the text has not yet been reviewed clause by clause.",
  legend: [
    { rating: "green" as const, text: "No conflict found on the points checked." },
    { rating: "yellow" as const, text: "A possible conflict or an unexamined ground that needs a legal adviser's review." },
    { rating: "red" as const, text: "A conflict the Conseil constitutionnel has already ruled on, or a clear conflict with the constitutional text." },
    { rating: "grey" as const, text: "Not yet reviewed against the text." },
  ],
  methodology: [
    "Benchmarks checked for each bill: the 1958 Constitution (in particular Articles 34 on the domain of law, 40 on financial admissibility of amendments, 45 on the readings procedure, 47 and 47-1 on budget and social-security finance, and 49 on government responsibility); the 1789 Declaration of the Rights of Man and of the Citizen, which is part of the constitutional block; the 1946 Preamble; and the Conseil constitutionnel's case law, including recognised constitutional objectives such as the right to decent housing.",
    "EU cross-checks are placeholders until verified. For each one, confirm the current stage on EUR-Lex, the Legislative Observatory (OEIL) of the European Parliament, and the Council's public register.",
    "To add or update a bill, edit data/monitor/bills.json. Each entry takes the fields below.",
  ],
  schema: `{
  id, title, stage, stageDate, summary, rating: "green|yellow|red|grey",
  constitutionalPoints: [{ ref, topic, rating, note }],
  euLinks: [{ instrument, stage, relation: "complementary|interchangeable|conflict|none", note, verifyAt }],
  sources: [{ label, url }], lastReviewed
}`,
  footer: "Sources: Assemblée nationale, LCP, Batiactu (see each entry). Data reflects reporting available at the time of the last review; check the official sources for current status.",
};
