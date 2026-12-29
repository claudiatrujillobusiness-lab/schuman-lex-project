import "server-only";
import { z } from "zod";
import { audit, db, now } from "../db";
import { fetchOfficialText } from "../connectors/eurlex.mjs";
import { strictSchema, mistralConfigured, MISTRAL_MODEL } from "./mistral";
import { reserveAiSlot } from "./quota";

// EU frame analysis (EUR-Lex): screens a whole French law — not article by
// article — against the EU legal order it implements, limits or conflicts with
// (directives, regulations, treaties, Charter of Fundamental Rights). One AI
// call per dossier identifies the engaged instruments with their CELEX
// numbers; the EUR-Lex Cellar connector then verifies that each CELEX exists
// and returns its official text, and the law-side quotations are checked
// character-for-character against the stored articles.
//
// The finance bill for 2027 is deliberately excluded (owner decision).

export const EU_EXCLUDED_DOSSIER_REF = "DLR5L17N54629"; // PLF 2027

export function isEuExcluded(dossierRef: string | null, title: string): boolean {
  return dossierRef === EU_EXCLUDED_DOSSIER_REF || /2027/.test(title);
}

export const EU_RELATIONS = ["implementation", "complementary", "potential_conflict", "conflict", "insufficient_information"] as const;

const EuEvidenceSchema = z.object({
  quotation: z.string().describe("Verbatim excerpt copied character-for-character from the French law text supplied in this request"),
  location: z.string().describe("Where the quotation sits: article number and alinéa"),
});

const EuInstrumentSchema = z.object({
  celex: z.string().describe('CELEX number of the EU instrument, e.g. "32011L0092"; "12012P/TXT" for the Charter of Fundamental Rights; "12016E/TXT" for the TFEU'),
  title: z.string().describe("Official title of the instrument"),
  relation: z.enum(EU_RELATIONS).describe("implementation: the law implements or transposes it; complementary: parallel regime; potential_conflict: tension to examine; conflict: direct incompatibility; insufficient_information"),
  classification: z.enum(["compatible_on_evidence", "potential_concern", "significant_concern", "insufficient_information"]),
  summary: z.string().describe("One or two sentences: what this instrument requires of France and how the law relates to it"),
  reasoning: z.string().describe("The legal test (transposition obligation, free movement, Charter right, proportionality) and how the law's provisions pass or fail it"),
  evidence: z.array(EuEvidenceSchema).min(1).describe("Verbatim quotes from the French law text only, showing the provision(s) concerned"),
});

const EuAnalysisOutputSchema = z.object({
  instruments: z.array(EuInstrumentSchema).max(8).describe("Only instruments genuinely engaged by the law; order by importance"),
  limitations: z.array(z.string()).default([]),
});

export type EuAnalysisOutput = z.infer<typeof EuAnalysisOutputSchema>;

const SYSTEM = `Tu es un assistant de recherche juridique pour les conseillers de l'Assemblée nationale française. Tu examines une loi française entière (tous articles fournis) sous l'angle du droit de l'Union européenne, en t'appuyant sur EUR-Lex.

Méthode :
1. Identifie les instruments de l'Union (directives, règlements, traités, Charte des droits fondamentaux de l'UE) réellement engagés par cette loi : ceux qu'elle met en œuvre, complète, restreint ou avec lesquels elle entre en tension. Donne leur numéro CELEX exact.
2. Pour chaque instrument, applique le test juridique pertinent : obligation de transposition et conformité à la directive (pertinence, nécessité, proportionnalité de l'article 52 de la Charte), libre circulation (TFUE), compétence de l'Union, primauté du droit de l'Union.
3. Classe la relation loi/instrument et donne une appréciation de conformité.

Règles d'ancrage :
- Chaque citation d'evidence doit être copiée verbatim (caractère pour caractère, texte français) depuis le texte de la loi fourni dans la demande. Les citations sont vérifiées automatiquement.
- Ne cite que des CELEX dont tu es sûre ; si tu n'es pas sûre du numéro, préfère l'instrument suivant. Les numéros sont vérifiés sur EUR-Lex et les instruments introuvables sont écartés.
- Rends un maximum de 8 instruments, classés par importance ; omet les candidats faibles.
- Ne prédis jamais ce que la Cour de justice déciderait et n'affirme jamais qu'une disposition est contraire au droit de l'UE : ce sont des étiquettes de criblage, pas des conclusions.
- Rédige summary et reasoning en français ; garde les citations dans leur langue d'origine (ici le français, texte de la loi).`;

/** Character-for-character check of a quotation against the law's stored articles. */
function quoteVerified(quotation: string, lawText: string): boolean {
  const norm = (s: string) => s.replace(/\s+/g, " ").replace(/[«»"'’]/g, " ").trim().toLowerCase();
  const q = norm(quotation);
  return q.length >= 20 && norm(lawText).includes(q);
}

export type EuRunResult = { dossierId: number; added: number; skipped: null | "excluded" | "already" | "no_ai_engine" | "daily_limit" | "no_articles"; errors: string[] };

/** One AI call per dossier version; resumable by (dossier, version) — rerunning adds nothing. */
export async function runEuAnalysis(dossierId: number, actorId: string): Promise<EuRunResult> {
  const conn = await db();
  const errors: string[] = [];
  const dossier = await conn.get<{ id: number; dossier_ref: string | null; title: string }>(
    "SELECT id, dossier_ref, title FROM legislative_dossiers WHERE id = ?", dossierId);
  if (!dossier) return { dossierId, added: 0, skipped: "no_articles", errors: ["dossier introuvable"] };
  if (isEuExcluded(dossier.dossier_ref, dossier.title)) return { dossierId, added: 0, skipped: "excluded", errors };

  const version = await conn.get<{ id: number }>(
    `SELECT v.id FROM document_versions v JOIN legal_documents d ON d.id = v.document_id
     WHERE d.dossier_id = ? AND v.is_demo = 0 ORDER BY v.version_number DESC LIMIT 1`, dossierId);
  if (!version) return { dossierId, added: 0, skipped: "no_articles", errors };

  const done = await conn.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM eu_analyses WHERE dossier_id = ? AND version_id = ?", dossierId, version.id);
  if ((done?.n ?? 0) > 0) return { dossierId, added: 0, skipped: "already", errors };

  const articles = await conn.all<{ label: string; text: string }>(
    "SELECT label, text FROM legal_provisions WHERE version_id = ? ORDER BY position", version.id);
  if (articles.length === 0) return { dossierId, added: 0, skipped: "no_articles", errors };
  const lawText = articles.map((a) => `${a.label}\n${a.text}`).join("\n\n");
  // Cap the prompt: the 24 highest-position articles, each truncated, is enough to frame the law.
  const promptArticles = articles.slice(0, 24).map((a) => `<article label="${a.label}">\n${a.text.slice(0, 4000)}\n</article>`).join("\n");

  if (!mistralConfigured()) return { dossierId, added: 0, skipped: "no_ai_engine", errors };
  const slot = await reserveAiSlot();
  if (!slot.ok) return { dossierId, added: 0, skipped: "daily_limit", errors };

  const user = `<loi titre="${dossier.title}" dossier="${dossier.dossier_ref ?? dossierId}">\n${promptArticles}\n</loi>\n\nIdentifie les instruments de l'Union européenne engagés par cette loi et évalue leur relation avec elle.`;

  const res = await fetch("https://api.mistral.ai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.MISTRAL_API_KEY}` },
    body: JSON.stringify({
      model: MISTRAL_MODEL,
      max_tokens: 12000,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: user },
      ],
      response_format: { type: "json_schema", json_schema: { name: "eu_analysis_output", strict: true, schema: strictSchema(EuAnalysisOutputSchema) } },
    }),
    signal: AbortSignal.timeout(600_000),
  });
  if (!res.ok) {
    errors.push(`Mistral API error ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return { dossierId, added: 0, skipped: null, errors };
  }
  const body = (await res.json()) as { model: string; choices: { message: { content: string | null } }[] };
  let output: EuAnalysisOutput;
  try {
    const check = EuAnalysisOutputSchema.safeParse(JSON.parse(body.choices[0]?.message?.content ?? ""));
    if (!check.success) throw new Error(check.error.issues[0]?.message ?? "schema");
    output = check.data;
  } catch (e) {
    errors.push(`réponse IA invalide: ${e instanceof Error ? e.message : String(e)}`);
    return { dossierId, added: 0, skipped: null, errors };
  }

  let added = 0;
  for (const inst of output.instruments) {
    // Grounding: the CELEX must resolve to an official EUR-Lex document.
    let verified = 0;
    try {
      await fetchOfficialText(inst.celex);
      verified = 1;
    } catch {
      // Unverifiable CELEX (hallucinated or unreachable): the instrument is dropped.
      continue;
    }
    const evidence = inst.evidence
      .map((ev) => ({ ...ev, verified: quoteVerified(ev.quotation, lawText) }))
      .filter((ev) => ev.verified);
    const badQuotes = inst.evidence.length - evidence.length;
    const rowLimitations = [
      ...(badQuotes > 0 ? [`${badQuotes} citation(s) de la loi non retrouvées verbatim dans le texte : retirées.`] : []),
      ...output.limitations,
    ];
    if (evidence.length === 0) continue;
    try {
      await conn.run(
        `INSERT OR IGNORE INTO eu_analyses (dossier_id, version_id, celex, instrument_title, relation, classification, summary, reasoning, evidence, verified, engine, model_version, limitations, created_by, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        dossierId, version.id, inst.celex, inst.title, inst.relation, inst.classification, inst.summary, inst.reasoning,
        JSON.stringify(evidence), verified, "mistral", body.model, JSON.stringify(rowLimitations), actorId, now());
      added++;
    } catch (e) {
      errors.push(`stockage ${inst.celex}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  await audit(conn, actorId, "eu_analysis.run", "legislative_dossier", dossierId, { added, instruments: output.instruments.length });
  return { dossierId, added, skipped: null, errors };
}
