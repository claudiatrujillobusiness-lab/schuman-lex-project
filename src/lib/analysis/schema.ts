import { z } from "zod";

// Structured output contract for every analysis engine (spec §6.7).
// The application rejects anything that does not validate against it.

export const CLASSIFICATION_VALUES = ["compatible_on_evidence", "potential_concern", "significant_concern", "insufficient_information"] as const;
export const RELATIONSHIP_VALUES = ["direct_relevance", "potential_restriction", "possible_conflict", "existing_interpretation", "insufficient_information"] as const;

export const EvidenceSchema = z.object({
  source_id: z.string().describe('"PROVISION" for the legislative text under review, a constitutional reference id (e.g. "DDHC-art-11"), or a decision number (e.g. "2009-580 DC")'),
  quotation: z.string().describe("Verbatim excerpt copied character-for-character from that source, 1-2 sentences"),
  location: z.string().describe("Where the quotation sits: paragraph, considérant number, alinéa"),
});

export const FindingSchema = z.object({
  reference_id: z.string().describe("Id of the constitutional reference, from the candidate list only"),
  category: z.string(),
  principle: z.string().describe("The protected right, principle or rule involved"),
  relationship: z.enum(RELATIONSHIP_VALUES),
  classification: z.enum(CLASSIFICATION_VALUES),
  reasoning: z.string().describe("Why the provision engages this reference and what legal test applies"),
  arguments_for_conflict: z.array(z.string()),
  arguments_for_compatibility: z.array(z.string()),
  missing_safeguards: z.array(z.string()),
  questions: z.array(z.string()).describe("Questions requiring parliamentary or legal review"),
  supporting_decisions: z.array(z.string()).describe("Decision numbers from the candidate list that address a similar issue"),
  evidence: z.array(EvidenceSchema),
});

export const AnalysisOutputSchema = z.object({
  legal_concepts: z.array(z.string()),
  overall_classification: z.enum(CLASSIFICATION_VALUES),
  summary: z.string(),
  findings: z.array(FindingSchema),
  limitations: z.array(z.string()),
});

export type AnalysisOutput = z.infer<typeof AnalysisOutputSchema>;
export type Finding = z.infer<typeof FindingSchema>;
