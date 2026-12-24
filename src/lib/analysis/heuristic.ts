import "server-only";
import { CONCEPT_BY_ID, SEVERITY, type Classification } from "../concepts";
import { REASON_CITED, type Retrieval } from "../retrieval";
import { fold } from "../text";
import type { AnalysisOutput, Finding } from "./schema";

// Rule-based engine: used when no AI model is configured (or as a fallback).
// It maps detected legal concepts to candidate references and flags them for
// review. It does not weigh safeguards — it says so in its limitations.

const RESTRICTIVE = /(interdi|interromp|interruption|puni|sanction|amende|emprisonnement|collect|conserv|restrei|suspend|ferm|retir|dissol|surveill|requisition|exprop|abroge|supprim|obligation de|tenu de|ne peut|ne peuvent)/;
const RIGHTS_CONCEPTS = new Set(["expression", "privacy", "liberty", "assembly", "penal", "property", "equality"]);

function sentences(text: string): string[] {
  return text.split(/(?<=[.;:!?])\s+|\n/).map((s) => s.trim()).filter((s) => s.length > 15);
}

function sentenceWith(text: string, needles: string[]): string | null {
  const ss = sentences(text);
  for (const n of needles) {
    const hit = ss.find((s) => fold(s).replace(/[’`]/g, "'").replace(/‑/g, "-").includes(n));
    if (hit) return hit.length > 400 ? hit.slice(0, hit.lastIndexOf(" ", 400)) : hit;
  }
  return null;
}

export function reasonHeuristically(input: { provisionText: string; retrieval: Retrieval; language: "en" | "fr" }): AnalysisOutput {
  const fr = input.language === "fr";
  const restrictive = RESTRICTIVE.test(fold(input.provisionText));
  const findings: Finding[] = [];

  // Explicit citations first, then each concept found in the provision itself
  // contributes its primary (first-listed) reference.
  const provisionConcepts = input.retrieval.concepts.filter((c) => c.source === "provision");
  const plan: { ref: (typeof input.retrieval.constitution)[number]; conceptId: string | null; explicit: boolean }[] = [];
  const used = new Set<string>();
  for (const ref of input.retrieval.constitution.filter((r) => r.reasons.includes(REASON_CITED))) {
    plan.push({ ref, conceptId: provisionConcepts.find((c) => CONCEPT_BY_ID[c.id].refs.includes(ref.id))?.id ?? null, explicit: true });
    used.add(ref.id);
  }
  for (const c of provisionConcepts) {
    const ref = CONCEPT_BY_ID[c.id].refs.map((id) => input.retrieval.constitution.find((r) => r.id === id)).find((r) => r && !used.has(r.id));
    if (ref) { plan.push({ ref, conceptId: c.id, explicit: false }); used.add(ref.id); }
  }

  for (const { ref, conceptId, explicit } of plan.slice(0, 5)) {
    const concept = conceptId ? CONCEPT_BY_ID[conceptId] : null;
    const matched = input.retrieval.concepts.find((c) => c.id === concept?.id)?.matched ?? [];
    const engagesRight = !!concept && RIGHTS_CONCEPTS.has(concept.id) && restrictive;
    const classification: Classification = engagesRight ? "potential_concern" : "insufficient_information";
    const provisionQuote = sentenceWith(input.provisionText, matched) ?? sentences(input.provisionText)[0] ?? input.provisionText.slice(0, 200);
    const refQuote = sentences(ref.text)[0] ?? ref.text.slice(0, 240);
    const decisions = input.retrieval.decisions.filter((d) => d.reasons.some((r) => r.startsWith("matches") || r.startsWith("Council"))).slice(0, 2);
    const decisionEvidence = decisions.flatMap((d) => {
      const q = sentenceWith(d.passages[0]?.text ?? "", (concept?.decisionQuery ?? []).map(fold)) ?? sentences(d.passages[0]?.text ?? "")[0];
      return q ? [{ source_id: d.id, quotation: q, location: fr ? "Passage retrouvé par la recherche" : "Passage found by retrieval" }] : [];
    });
    findings.push({
      reference_id: ref.id,
      category: concept?.category ?? "Parliament",
      principle: concept?.label ?? ref.label,
      relationship: explicit ? "direct_relevance" : engagesRight ? "potential_restriction" : "direct_relevance",
      classification,
      reasoning: fr
        ? `La disposition contient des termes (${matched.join(", ") || "référence explicite"}) qui relèvent de « ${concept?.label ?? ref.label} ». ${engagesRight ? "Elle semble restreindre l'exercice d'un droit ou d'une liberté : un contrôle de nécessité, d'adéquation et de proportionnalité est requis." : "Le lien doit être confirmé par un juriste."}`
        : `The provision uses terms (${matched.join(", ") || "explicit citation"}) that fall under "${concept?.label ?? ref.label}". ${engagesRight ? "It appears to restrict the exercise of a right or freedom, so necessity, appropriateness and proportionality must be examined." : "The connection needs to be confirmed by a lawyer."}`,
      arguments_for_conflict: engagesRight ? [fr ? "La mesure limite l'exercice d'un droit constitutionnellement protégé." : "The measure limits the exercise of a constitutionally protected right."] : [],
      arguments_for_compatibility: [fr ? "Les garanties prévues par le texte (durée, motivation, contrôle) n'ont pas été évaluées par le moteur à règles." : "Safeguards in the text (duration, reasons, oversight) have not been weighed by the rule-based engine."],
      missing_safeguards: [],
      questions: concept?.questions ?? [],
      supporting_decisions: decisions.map((d) => d.id),
      evidence: [
        { source_id: "PROVISION", quotation: provisionQuote, location: fr ? "Texte de la disposition" : "Provision text" },
        { source_id: ref.id, quotation: refQuote, location: ref.label },
        ...decisionEvidence,
      ],
    });
  }

  const overall = findings.reduce<Classification>((acc, f) => (SEVERITY[f.classification] > SEVERITY[acc] ? f.classification : acc),
    findings.length ? "compatible_on_evidence" : "insufficient_information");
  return {
    legal_concepts: input.retrieval.concepts.map((c) => c.label),
    overall_classification: findings.length ? overall : "insufficient_information",
    summary: findings.length
      ? fr ? `Le moteur à règles a relevé ${findings.length} référence(s) constitutionnelle(s) à examiner.` : `The rule-based engine flagged ${findings.length} constitutional reference(s) for examination.`
      : fr ? "Aucun principe constitutionnel n'a été détecté par le moteur à règles." : "The rule-based engine detected no constitutional principle in this provision.",
    findings,
    limitations: [
      fr ? "Analyse générée par le moteur à règles (aucun modèle d'IA configuré) : elle signale des questions mais ne pèse ni les garanties ni la jurisprudence."
         : "Generated by the rule-based engine (no AI model configured): it flags questions but does not weigh safeguards or case law.",
    ],
  };
}
