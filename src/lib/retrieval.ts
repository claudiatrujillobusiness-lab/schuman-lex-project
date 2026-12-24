import { FR } from "./fr";
import "server-only";
import { db } from "./db";
import { search } from "./search";
import { CONCEPTS, type Concept } from "./concepts";
import { fold } from "./text";

/** Reason recorded when a constitutional reference is cited explicitly in the text. */
export const REASON_CITED = "citée explicitement dans le texte";

// Workflow B – constitutional reference retrieval (spec §6.2): hybrid retrieval
// combining explicit citation matching, concept mapping and French full-text
// search. Similarity is never treated as proof of relevance — candidates go to
// the reasoning step, which must justify every finding.

export type MatchedConcept = { id: string; label: string; category: string; matched: string[]; source: "provision" | "memorandum" };

export type RefCandidate = {
  id: string; label: string; instrument: string; text: string; url: string;
  score: number; reasons: string[];
};

export type DecisionCandidate = {
  id: string; title: string; date: string | null; law_title: string | null; outcome: string | null; url: string;
  topics: string[]; passages: { chunkId: number; text: string }[]; score: number; reasons: string[];
};

export type Retrieval = {
  concepts: MatchedConcept[];
  constitution: RefCandidate[];
  decisions: DecisionCandidate[];
};

const STOP = new Set(("alinea article articles present code ainsi ledit ladite lesdits loi lois mots dans pour avec sont etre cette ceux celle celles leurs leur elles aussi entre apres avant lorsque lorsqu sous plus moins tout toute toutes tous dont elle ils comme ainsi redige redigee complete completee modifie modifiee supprime supprimes remplaces remplace phrase premiere deuxieme troisieme")
  .split(" "));

function ftsTerms(text: string, max = 10): string[] {
  const counts = new Map<string, number>();
  for (const w of fold(text).match(/[a-z]{6,}/g) ?? []) {
    if (STOP.has(w)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, max).map(([w]) => w);
}


export function detectConcepts(text: string): (Concept & { matched: string[] })[] {
  const f = fold(text).replace(/[’`]/g, "'").replace(/‑/g, "-");
  return CONCEPTS.map((c) => ({ ...c, matched: c.keywords.filter((k) => f.includes(k)) }))
    .filter((c) => c.matched.length > 0)
    .sort((a, b) => b.matched.length - a.matched.length);
}

function explicitCitations(text: string): string[] {
  const f = fold(text);
  const ids = new Set<string>();
  for (const m of f.matchAll(/articles? (\d+(?:-\d+)?) de la constitution/g)) ids.add(`C1958-art-${m[1]}`);
  for (const m of f.matchAll(/articles? (\d+) de la declaration des droits de l'homme/g)) ids.add(`DDHC-art-${m[1]}`);
  for (const m of f.matchAll(/articles? (\d+) de la charte de l'environnement/g)) ids.add(`CE2004-art-${m[1]}`);
  for (const m of f.matchAll(/alinea (\d+) du preambule de (?:la constitution de )?1946/g)) ids.add(`P1946-al-${m[1]}`);
  return [...ids];
}

export async function retrieve(provisionText: string, context = ""): Promise<Retrieval> {
  const conn = await db();
  const concepts = detectConcepts(provisionText);
  const contextConcepts = context ? detectConcepts(context).filter((c) => !concepts.some((x) => x.id === c.id)).slice(0, 2) : [];
  const allConcepts = [...concepts, ...contextConcepts];

  // --- constitutional references
  const refs = new Map<string, { score: number; reasons: string[] }>();
  const bump = (id: string, score: number, reason: string) => {
    const e = refs.get(id) ?? { score: 0, reasons: [] };
    e.score += score;
    if (!e.reasons.includes(reason)) e.reasons.push(reason);
    refs.set(id, e);
  };
  for (const id of explicitCitations(provisionText)) bump(id, 6, REASON_CITED);
  for (const c of allConcepts) {
    const weight = concepts.includes(c) ? 1 + Math.min(c.matched.length, 4) : 0.5;
    c.refs.forEach((id, i) => bump(id, weight * (1 - i * 0.12), `notion : ${FR[c.label] ?? c.label}${concepts.includes(c) ? "" : " (issu de l'exposé des motifs)"}`));
  }
  const terms = ftsTerms(provisionText);
  if (terms.length) {
    const rows = await search("constitution", { terms }, 6);
    rows.forEach((r, i) => bump(r.ref_id, 1.5 - i * 0.2, "correspondance dans le texte intégral"));
  }
  const top = [...refs.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, 9);
  const constitution: RefCandidate[] = [];
  for (const [id, e] of top) {
    const r = await conn.get<Omit<RefCandidate, "score" | "reasons">>("SELECT id, label, instrument, text, url FROM constitutional_references WHERE id = ?", id);
    if (r) constitution.push({ ...r, score: Math.round(e.score * 10) / 10, reasons: e.reasons });
  }

  // --- Constitutional Council jurisprudence
  const phrases = [...new Set(allConcepts.flatMap((c) => c.decisionQuery))];
  const decisionHits = new Map<string, { score: number; chunks: Map<number, number>; reasons: Set<string> }>();
  const runDecisionQuery = async (q: { terms?: string[]; phrases?: string[] }, reason: string, weight: number) => {
    const rows = await search("decision", q, 40);
    for (const r of rows) {
      const e = decisionHits.get(r.ref_id) ?? { score: 0, chunks: new Map(), reasons: new Set<string>() };
      e.score += weight * Math.min(3, r.score);
      e.chunks.set(r.chunk_id, (e.chunks.get(r.chunk_id) ?? 0) + weight * r.score);
      e.reasons.add(reason);
      decisionHits.set(r.ref_id, e);
    }
  };
  if (phrases.length) await runDecisionQuery({ phrases }, "correspond aux principes constitutionnels en cause", 1);
  if (terms.length) await runDecisionQuery({ terms: terms.slice(0, 6) }, "similitude de texte intégral avec la disposition", 0.6);

  const foldedConceptTopics = allConcepts.flatMap((c) => c.decisionQuery.map(fold));
  const decisions: DecisionCandidate[] = [];
  for (const [id, e] of decisionHits) {
    const d = await conn.get<{ id: string; title: string; date: string | null; law_title: string | null; outcome: string | null; url: string; topics: string }>(
      "SELECT id, title, decision_date AS date, law_title, outcome, url, topics FROM court_decisions WHERE id = ?", id);
    if (!d) continue;
    const topics = JSON.parse(d.topics) as string[];
    const topicHit = topics.some((t) => foldedConceptTopics.some((q) => fold(t).includes(q.split(" ").slice(0, 3).join(" "))));
    const passages: { chunkId: number; text: string }[] = [];
    for (const [cid] of [...e.chunks.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2)) {
      const c = await conn.get<{ id: number; text: string }>("SELECT id, text FROM legal_chunks WHERE id = ?", cid);
      if (c) passages.push({ chunkId: c.id, text: c.text });
    }
    const reasons = [...e.reasons];
    if (topicHit) reasons.push("les thèmes abstraits de la décision correspondent");
    decisions.push({ ...d, topics, passages, score: Math.round((e.score + (topicHit ? 3 : 0)) * 10) / 10, reasons });
  }
  decisions.sort((a, b) => b.score - a.score);

  return {
    concepts: allConcepts.map((c) => ({ id: c.id, label: c.label, category: c.category, matched: c.matched, source: concepts.includes(c) ? "provision" as const : "memorandum" as const })),
    constitution,
    decisions: decisions.slice(0, 4),
  };
}
