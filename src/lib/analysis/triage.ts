import "server-only";
import { db, now } from "../db";
import { CONCEPTS } from "../concepts";
import { fold } from "../text";

// Free triage: no AI, no cost, no daily limit. It ranks the articles of a text by
// how strongly they touch rights or restrict conduct, so the paid AI screen can
// start with the articles most likely to need review. A score is a keyword signal,
// not a legal assessment, and it is stored apart from analyses.
//
// A sentence-matching version (comparing sentences with the constitutional texts) was
// tried and rejected: it missed the article the Conseil later censured and flagged
// institutional boilerplate instead.

// Only rights-related concepts count; tax, competence and similar concepts do not raise the score.
const RIGHTS = new Set(["expression", "privacy", "liberty", "assembly", "penal", "justice", "property", "equality", "social", "environment"]);

/** Articles scoring at least this are sent to the AI screen. */
export const FLAG_SCORE = 6;

// Whole-word stems on folded text (no accents). Stricter than the rule-based engine's
// list, which matched inside words (e.g. "collect" in "collectivités").
const RESTRICTIVE_TRIAGE = /\b(interdi\w*|interromp\w*|puni\w*|sanction\w*|amende\w*|emprisonn\w*|collecte\w*|conserv\w*|restrein\w*|suspen\w*|fermeture|retir\w*|dissol\w*|surveill\w*|requisition\w*|exproprie\w*|abroge\w*|supprim\w*|obligation de|tenu de)\b/;
// Generic in legal drafting, so it counts for less on its own.
const GENERIC_RESTRICTIVE = /\bne peut(ent)?\b/;

export type TriageSignal = { score: number; signals: string[] };

// Extra vocabulary for the triage, beyond the concept keywords: online platforms, minors,
// schools, personal data and age checks. Phrases are matched after normalising punctuation.
const EXTRA_TERMS: Record<string, string[]> = {
  expression: ["reseaux sociaux", "plateforme en ligne", "service de communication", "contenus en ligne", "presse", "medias"],
  privacy: ["donnees personnelles", "donnees a caractere personnel", "verification de l age", "preuve de son age", "identite numerique"],
  social: ["mineurs", "mineur", "enfants", "enfant", "jeunes", "scolaire", "ecole", "lycee", "college"],
  liberty: ["interdiction d acces", "acces aux services"],
  equality: ["discrimination"],
  penal: ["amende", "peine", "delit"],
};

const normalise = (s: string) => fold(s).replace(/[’'`‑-]/g, " ").replace(/\s+/g, " ").trim();

export function triageText(text: string): TriageSignal {
  const signals: string[] = [];
  let score = 0;
  const folded = fold(text);
  const restrictive = folded.match(RESTRICTIVE_TRIAGE);
  if (restrictive) { score += 3; signals.push(`restrictive wording: "${restrictive[0]}"`); }
  else if (GENERIC_RESTRICTIVE.test(folded)) { score += 1; signals.push('restrictive wording: "ne peut"'); }
  const norm = normalise(text);
  for (const c of CONCEPTS) {
    if (!RIGHTS.has(c.id)) continue;
    const hits = [...new Set([...c.keywords, ...(EXTRA_TERMS[c.id] ?? [])].map(normalise))].filter((t) => t && norm.includes(t));
    // A concept needs at least two distinct terms: one stray word (e.g. "recours", "entreprise") is not enough.
    if (hits.length < 2) continue;
    score += 2;
    signals.push(`${c.label} (${hits.slice(0, 3).join(", ")})`);
  }
  return { score, signals };
}

/** Scores every article of a text version and stores the results (overwriting earlier triage). */
export async function triageVersion(versionId: number): Promise<number> {
  const conn = await db();
  const rows = await conn.all<{ id: number; text: string }>("SELECT id, text FROM legal_provisions WHERE version_id = ? ORDER BY position", versionId);
  const t = now();
  await conn.tx(async (x) => {
    for (const r of rows) {
      const { score, signals } = triageText(r.text);
      await x.run(`INSERT INTO triage_results (provision_id, version_id, score, signals, triaged_at) VALUES (?,?,?,?,?)
        ON CONFLICT(provision_id) DO UPDATE SET score = excluded.score, signals = excluded.signals, triaged_at = excluded.triaged_at`,
        r.id, versionId, score, JSON.stringify(signals), t);
    }
  });
  return rows.length;
}
