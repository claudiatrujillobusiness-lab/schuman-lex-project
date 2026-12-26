import { isExactExcerpt } from "../text";
import { unresolvedCitations } from "./citations";
import type { SourcePack } from "./pack";
import type { AnalysisOutput } from "./schema";

// Workflow E – independent verification (spec §6.5). Deterministic, and
// checked against the exact source pack the engine was given — not the wider
// database — so nothing can pass unless it came from what the AI read:
//  1. the constitutional reference must be one of the references supplied;
//  2. supporting decisions must be decisions supplied;
//  3. every quotation must appear verbatim in the supplied text of its source
//     (for decisions: in the passages supplied, not elsewhere in the decision);
//  4. every legal source mentioned anywhere in the finding's prose must be
//     traceable to the pack (see citations.ts).
// A finding failing 1, 3 (any quotation) or 4 is excluded from conclusions.

export type VerifiedEvidence = { source_kind: "provision" | "constitution" | "decision" | "unknown"; source_id: string; quotation: string; location: string; verified: boolean; note: string | null };
export type VerifiedFinding = AnalysisOutput["findings"][number] & {
  verification_status: "verified" | "partially_verified" | "failed";
  verification_notes: string[];
  checked_evidence: VerifiedEvidence[];
  resolved_decisions: string[];
};

export function normalizeDecisionId(s: string) {
  return s.replace(/^(décision|decision)\s*(n°)?\s*/i, "").replace(/\s+/g, " ").replace(/\s*(DC|QPC)$/i, " $1").trim().toUpperCase();
}

export function verify(output: AnalysisOutput, pack: SourcePack): VerifiedFinding[] {
  const refs = new Map(pack.references.map((r) => [r.id, r]));
  const decisions = new Map(pack.decisions.map((d) => [normalizeDecisionId(d.id), d]));

  return output.findings.map((f) => {
    const notes: string[] = [];
    const ref = refs.get(f.reference_id);
    if (!ref) notes.push(`Constitutional reference "${f.reference_id}" was not among the sources supplied to the engine.`);

    const resolved: string[] = [];
    for (const d of f.supporting_decisions) {
      const hit = decisions.get(normalizeDecisionId(d));
      if (hit) resolved.push(hit.id);
      else notes.push(`Decision "${d}" was not among the sources supplied and was removed.`);
    }

    const checked: VerifiedEvidence[] = f.evidence.map((e) => {
      const base = { source_id: e.source_id, quotation: e.quotation, location: e.location };
      if (e.source_id === "PROVISION") {
        const ok = isExactExcerpt(e.quotation, pack.provision.text);
        return { ...base, source_kind: "provision", verified: ok, note: ok ? null : "Citation introuvable mot pour mot dans la disposition examinée." };
      }
      const r = refs.get(e.source_id);
      if (r) {
        const ok = isExactExcerpt(e.quotation, r.text);
        return { ...base, source_kind: "constitution", verified: ok, note: ok ? null : "Citation introuvable mot pour mot dans le texte constitutionnel fourni." };
      }
      const d = decisions.get(normalizeDecisionId(e.source_id));
      if (d) {
        const ok = d.passages.some((p) => isExactExcerpt(e.quotation, p));
        return { ...base, source_id: d.id, source_kind: "decision", verified: ok, note: ok ? null : "Citation introuvable mot pour mot dans les passages de décision fournis." };
      }
      return { ...base, source_kind: "unknown", verified: false, note: "Source absente des sources fournies." };
    });

    const bad = checked.filter((c) => !c.verified).length;
    if (bad) notes.push(`${bad} of ${checked.length} quotation(s) could not be verified against the supplied sources.`);
    if (!checked.some((c) => c.verified && c.source_kind === "provision")) notes.push("Aucune citation vérifiée du texte examiné.");
    if (!checked.some((c) => c.verified && c.source_kind === "constitution")) notes.push("Aucune citation vérifiée de la référence constitutionnelle.");

    const prose = [f.principle, f.reasoning, ...f.arguments_for_conflict, ...f.arguments_for_compatibility, ...f.missing_safeguards, ...f.questions].join("\n");
    const untraced = unresolvedCitations(prose, pack);
    for (const u of untraced) notes.push(`Mentions “${u.mention}” — ${u.reason}. Possible hallucination.`);

    const status: VerifiedFinding["verification_status"] =
      !ref || untraced.length > 0 || checked.length === 0 || checked.some((c) => !c.verified) ? "failed" : notes.length === 0 ? "verified" : "partially_verified";
    return { ...f, verification_status: status, verification_notes: notes, checked_evidence: checked, resolved_decisions: resolved };
  });
}

/** Analysis-level prose (summary, limitations) gets the same citation check. */
export function checkAnalysisProse(output: AnalysisOutput, pack: SourcePack): string[] {
  return unresolvedCitations([output.summary, ...output.limitations].join("\n"), pack)
    .map((u) => `⚠ The summary mentions “${u.mention}” — ${u.reason}. Treat that statement as unverified.`);
}
