import "server-only";
import { audit, db, now } from "../db";
import { SEVERITY, type Classification } from "../concepts";
import { retrieve } from "../retrieval";
import { mistralConfigured, MISTRAL_MODEL, reasonWithMistral } from "./mistral";
import { reasonHeuristically } from "./heuristic";
import type { AnalysisOutput } from "./schema";
import { checkAnalysisProse, verify } from "./verify";
import { buildPack, packHash } from "./pack";
import { reserveAiSlot } from "./quota";

// Pipeline (spec §6.6): extract → retrieve → reason → classify → verify →
// draft → human review. The AI never sets a "validated" status.

/**
 * aiOnly: used by the automatic screen. It never falls back to the rule-based
 * engine (which would record a weak analysis that blocks a later real one).
 * It returns null when the AI engine is unavailable or the daily limit is reached,
 * and throws when the AI call itself fails.
 */
export async function runAnalysis(provisionId: number, actorId: string, language: "en" | "fr", opts: { aiOnly?: boolean } = {}): Promise<number | null> {
  const conn = await db();
  const prov = await conn.get<{ id: number; label: string; text: string; doc_title: string; memorandum: string | null }>(
    `SELECT p.id, p.label, p.text, d.title AS doc_title, d.memorandum
     FROM legal_provisions p JOIN document_versions v ON v.id = p.version_id JOIN legal_documents d ON d.id = v.document_id WHERE p.id = ?`, provisionId);
  if (!prov) throw new Error("Provision not found");

  const retrieval = await retrieve(prov.text, prov.memorandum ?? "");
  // The pack is the only material the engine sees, and the only material its output is checked against.
  const pack = buildPack({ provisionLabel: prov.label, provisionText: prov.text, documentTitle: prov.doc_title, memorandum: prov.memorandum, retrieval });
  const started = Date.now();
  let output: AnalysisOutput;
  let engine = "rule-based";
  let model: string | null = null;
  let tokens = { input: null as number | null, output: null as number | null };
  const extraLimitations: string[] = [];

  let useAi = mistralConfigured();
  if (opts.aiOnly && !useAi) return null;
  if (useAi) {
    const slot = await reserveAiSlot();
    if (!slot.ok) {
      if (opts.aiOnly) return null;
      useAi = false;
      extraLimitations.push(`La limite quotidienne de ${slot.limit} analyses IA a été atteinte ; cette analyse utilise le moteur à règles. Le moteur IA sera de nouveau disponible demain.`);
    }
  }

  if (useAi) {
    try {
      const r = await reasonWithMistral({ pack, conceptLabels: retrieval.concepts.map((c) => c.label), language });
      output = r.output;
      engine = "mistral";
      model = r.model;
      tokens = { input: r.inputTokens, output: r.outputTokens };
      await conn.run("INSERT INTO model_runs (provision_id, engine, model, status, input_tokens, output_tokens, duration_ms, created_at) VALUES (?,?,?,?,?,?,?,?)",
        prov.id, engine, model, "succeeded", tokens.input, tokens.output, Date.now() - started, now());
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await conn.run("INSERT INTO model_runs (provision_id, engine, model, status, duration_ms, error, created_at) VALUES (?,?,?,?,?,?,?)",
        prov.id, "mistral", MISTRAL_MODEL, "failed", Date.now() - started, msg.slice(0, 500), now());
      if (opts.aiOnly) throw new Error(msg);
      output = reasonHeuristically({ provisionText: prov.text, retrieval, language });
      extraLimitations.push(`Le moteur IA a échoué (${msg.slice(0, 160)}) ; l'analyse par règles est affichée à la place.`);
    }
  } else {
    output = reasonHeuristically({ provisionText: prov.text, retrieval, language });
  }

  const verified = verify(output, pack);
  extraLimitations.push(...checkAnalysisProse(output, pack));
  const excluded = verified.filter((f) => f.verification_status === "failed").length;
  if (excluded) extraLimitations.push(`⚠ ${excluded} constat(s) ont échoué aux contrôles d'ancrage et ont été exclus des conclusions.`);

  const usable = verified.filter((f) => f.verification_status !== "failed");
  const overall: Classification = usable.length
    ? usable.reduce<Classification>((a, f) => (SEVERITY[f.classification] > SEVERITY[a] ? f.classification : a), "compatible_on_evidence")
    : output.findings.length ? "insufficient_information" : output.overall_classification;
  // No human approval step: a result that passes the citation checks is published as "screened" (AI-generated or rule-based, see the engine).
  const status = output.findings.length > 0 && usable.length === 0 ? "verification_failed" : "screened";

  return conn.tx(async (t) => {
    const a = await t.run(`INSERT INTO legal_analyses (provision_id, status, overall_classification, summary, legal_concepts, limitations, retrieval, source_pack, source_pack_hash, engine, model_version, language, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      prov.id, status, overall, output.summary, JSON.stringify(output.legal_concepts), JSON.stringify([...output.limitations, ...extraLimitations]),
      JSON.stringify(retrieval), JSON.stringify(pack), packHash(pack), engine, model, language, actorId, now());
    const id = a.lastInsertRowid;
    for (let i = 0; i < verified.length; i++) {
      const f = verified[i];
      const r = await t.run(`INSERT INTO analysis_findings (analysis_id, reference_id, classification, relationship, category, principle, reasoning,
        arguments_conflict, arguments_compatibility, missing_safeguards, questions, decisions, verification_status, verification_notes, position)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, f.reference_id, f.classification, f.relationship, f.category, f.principle, f.reasoning,
        JSON.stringify(f.arguments_for_conflict), JSON.stringify(f.arguments_for_compatibility), JSON.stringify(f.missing_safeguards),
        JSON.stringify(f.questions), JSON.stringify(f.resolved_decisions), f.verification_status, JSON.stringify(f.verification_notes), i);
      for (const e of f.checked_evidence) {
        await t.run("INSERT INTO analysis_evidence (finding_id, source_kind, source_id, quotation, location, verified, note) VALUES (?,?,?,?,?,?,?)",
          r.lastInsertRowid, e.source_kind, e.source_id, e.quotation, e.location, e.verified ? 1 : 0, e.note);
      }
    }
    await t.run("UPDATE model_runs SET analysis_id = ? WHERE analysis_id IS NULL AND provision_id = ?", id, prov.id);
    await audit(t, actorId, "analysis.created", "legal_analysis", id, { provision: prov.id, engine, model, status, overall, findings: verified.length });
    return id;
  });
}
