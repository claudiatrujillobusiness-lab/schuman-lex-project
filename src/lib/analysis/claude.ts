import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { AnalysisOutputSchema, type AnalysisOutput } from "./schema";
import type { SourcePack } from "./pack";

// Workflows C + D (spec §6.3–6.4): legal reasoning and classification, grounded
// strictly in the retrieved sources. Model choice is configurable so the
// platform is not tied to a single model (spec §6.8).

export const CLAUDE_MODEL = process.env.LEX_MODEL || "claude-opus-5-5";
const EFFORT = (process.env.LEX_EFFORT || "high") as "low" | "medium" | "high" | "xhigh" | "max";

export function claudeConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.LEX_USE_CLAUDE === "1");
}

const SYSTEM = `You are a research assistant to the legal advisers of the French Assemblée nationale. You screen a single provision of a bill against the French "bloc de constitutionnalité" and produce a structured, evidence-linked research note for a qualified lawyer to check.

Method (two dimensions):
1. Which constitutional rule applies: constitutional text, constitutional objective or principle, fundamental right, institutional or procedural requirement, or established Constitutional Council case law.
2. What is the relationship with the provision: direct relevance, potential restriction, possible conflict, existing judicial interpretation, or insufficient information.
A provision that engages a right is not therefore unconstitutional: a restriction can be compatible if it pursues a constitutional objective and is necessary, appropriate and proportionate. Always give the arguments on both sides and name the missing safeguards or facts.

Classifications (screening labels, never binding conclusions):
- compatible_on_evidence: no specific incompatibility identified within the scope of the analysis
- potential_concern: a legal question warrants further examination
- significant_concern: strong, specifically supported arguments indicate a possible incompatibility
- insufficient_information: the relevant legal material or factual context is incomplete

Grounding rules — the supplied material is the only legal source you may use:
- Base every statement on the bill, the constitutional texts and the decision passages supplied in this request. Do not draw on legal knowledge from memory, even if you believe it is correct.
- reference_id must be one of the supplied reference ids; supporting_decisions must be supplied decision numbers.
- In every field, including reasoning, arguments, safeguards, questions, summary and limitations, do not mention any legal source that is not in the supplied material: no other constitutional articles, decisions, statutes, codes, treaties, EU or foreign law, courts or scholarship. Every such mention is detected automatically and the finding is discarded.
- If the supplied material is not enough to assess a point, say what is missing and use insufficient_information rather than filling the gap.
- Every quotation in evidence must be copied verbatim (character for character, French original) from the supplied text of that source; for decisions, from the supplied passages. Quote short passages. Quotations are checked automatically and any mismatch is flagged as unverified.
- Include at least one quotation from the provision itself (source_id "PROVISION") and one from the constitutional reference for each finding.
- Distinguish what the Constitutional Council has actually held (cite the decision) from your own interpretation (say "it could be argued").
- Do not predict how the Constitutional Council would decide and never state that a provision is unconstitutional.
- Only report references that are genuinely engaged; omit weak candidates. Order findings by importance.`;

/** The request is built from the source pack only — nothing else reaches the model. */
export async function reasonWithClaude(input: {
  pack: SourcePack; conceptLabels: string[]; language: "en" | "fr";
}): Promise<{ output: AnalysisOutput; model: string; inputTokens: number; outputTokens: number }> {
  const client = new Anthropic();
  const { pack } = input;
  const refs = pack.references
    .map((r) => `<reference id="${r.id}" label="${r.label}" instrument="${r.instrument}">\n${r.text}\n</reference>`).join("\n");
  const decisions = pack.decisions
    .map((d) => `<decision number="${d.id}" date="${d.date}" outcome="${d.outcome}" law="${d.law_title ?? ""}">\n${d.passages.map((p) => `<passage>\n${p}\n</passage>`).join("\n")}\n</decision>`).join("\n");
  const user = `<bill title="${pack.document_title}">
<explanatory_memorandum>
${pack.memorandum ?? "(none)"}
</explanatory_memorandum>
<provision label="${pack.provision.label}">
${pack.provision.text}
</provision>
</bill>

<candidate_constitutional_references>
${refs || "(none retrieved)"}
</candidate_constitutional_references>

<candidate_constitutional_council_decisions>
${decisions || "(none retrieved)"}
</candidate_constitutional_council_decisions>

Concepts detected by the retrieval step: ${input.conceptLabels.join("; ") || "none"}.

Write the research note for the provision above. Write all prose fields in ${input.language === "fr" ? "French" : "English"}; keep quotations in the original French.${process.env.LEX_BRIEF === "1" ? " Keep the note short: at most three findings, each prose field at most two sentences, and at most two quotations per finding." : ""}`;

  const res = await client.beta.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: EFFORT, format: betaZodOutputFormat(AnalysisOutputSchema) },
    system: SYSTEM,
    messages: [{ role: "user", content: user }],
  });
  if (res.stop_reason === "refusal") throw new Error(`The model declined this request (${res.stop_details?.category ?? "no category"}).`);
  if (res.stop_reason === "max_tokens") throw new Error("The model's answer was cut off (max_tokens).");
  if (!res.parsed_output) throw new Error("The model's answer did not match the required schema.");
  return { output: res.parsed_output, model: res.model, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
}
