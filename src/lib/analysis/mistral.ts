import "server-only";
import { z } from "zod";
import { AnalysisOutputSchema, type AnalysisOutput } from "./schema";
import type { SourcePack } from "./pack";

// Workflows C + D (spec §6.3–6.4): legal reasoning and classification, grounded
// strictly in the retrieved sources. Model choice is configurable so the
// platform is not tied to a single model (spec §6.8).

export const MISTRAL_MODEL = process.env.LEX_MODEL || "mistral-large-latest";
// Some subscription tiers no longer serve the default model (HTTP 403
// tier_not_allowed). When that happens the caller retries down this list, so
// analysis keeps working on cheaper tiers. Override with LEX_MODEL_FALLBACKS.
export const MODEL_FALLBACKS = (process.env.LEX_MODEL_FALLBACKS ?? "mistral-medium-latest,mistral-small-latest")
  .split(",").map((s) => s.trim()).filter(Boolean);
const MISTRAL_API = "https://api.mistral.ai/v1/chat/completions";
const MAX_TOKENS = 16000;

export function mistralConfigured(): boolean {
  return Boolean(process.env.MISTRAL_API_KEY);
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

/** Mistral strict mode rejects extra keywords and wants every object closed. */
export function strictSchema(schema: z.ZodType): Record<string, unknown> {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== "object") return node;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k === "$schema") continue;
      out[k] = walk(v);
    }
    if (out.type === "object" && out.properties) out.additionalProperties = false;
    return out;
  };
  return walk(z.toJSONSchema(schema)) as Record<string, unknown>;
}

/** One structured chat completion, retrying down the model list on 403 tier_not_allowed. */
export async function mistralChat(input: { system: string; user: string; schemaName: string; schema: z.ZodType; maxTokens?: number }): Promise<{ content: string; model: string; inputTokens: number; outputTokens: number }> {
  const candidates = [MISTRAL_MODEL, ...MODEL_FALLBACKS];
  let lastError: unknown = new Error("no model candidate");
  for (const model of candidates) {
    const res = await fetch(MISTRAL_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.MISTRAL_API_KEY}` },
      body: JSON.stringify({
        model,
        max_tokens: input.maxTokens ?? MAX_TOKENS,
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.user },
        ],
        response_format: { type: "json_schema", json_schema: { name: input.schemaName, strict: true, schema: strictSchema(input.schema) } },
      }),
      signal: AbortSignal.timeout(600_000),
    });
    if (res.status === 403) {
      // Tier does not serve this model: try the next candidate.
      lastError = new Error(`Mistral API error 403 (model ${model} not available in this subscription tier)`);
      continue;
    }
    if (!res.ok) throw new Error(`Mistral API error ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const body = (await res.json()) as {
      model: string;
      choices: { finish_reason: string; message: { content: string | null } }[];
      usage?: { prompt_tokens: number; completion_tokens: number };
    };
    const choice = body.choices?.[0];
    if (!choice) throw new Error("The Mistral API returned no answer.");
    if (choice.finish_reason === "length" || choice.finish_reason === "model_length") throw new Error("The model's answer was cut off (max_tokens).");
    if (choice.finish_reason === "error") throw new Error("The model declined this request or failed (finish_reason=error).");
    if (!choice.message?.content) throw new Error("The model's answer was empty.");
    return { content: choice.message.content, model: body.model, inputTokens: body.usage?.prompt_tokens ?? 0, outputTokens: body.usage?.completion_tokens ?? 0 };
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/** The request is built from the source pack only — nothing else reaches the model. */
export async function reasonWithMistral(input: {
  pack: SourcePack; conceptLabels: string[]; language: "en" | "fr";
}): Promise<{ output: AnalysisOutput; model: string; inputTokens: number; outputTokens: number }> {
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

  const r = await mistralChat({ system: SYSTEM, user, schemaName: "analysis_output", schema: AnalysisOutputSchema });
  let parsed: unknown;
  try {
    parsed = JSON.parse(r.content);
  } catch {
    throw new Error("The model's answer was not valid JSON.");
  }
  const check = AnalysisOutputSchema.safeParse(parsed);
  if (!check.success) throw new Error(`The model's answer did not match the required schema: ${check.error.issues[0]?.message ?? "unknown"}`);
  return {
    output: check.data,
    model: r.model,
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
  };
}
