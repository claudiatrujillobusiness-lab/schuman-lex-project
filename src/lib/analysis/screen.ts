import "server-only";
import { audit, db } from "../db";
import { runAnalysis } from "./run";
import { mistralConfigured } from "./mistral";
import { FLAG_SCORE, triageVersion } from "./triage";
import { documentInScope } from "../scope";

// Automatic constitutional screen (the pre-vote check), in three steps:
//  1. free triage of every article (no AI, see triage.ts);
//  2. the AI screens every in-scope article not yet analysed (AI_SCREEN_SCOPE=all, the
//     default), highest triage score first, in batches of AI_SCREEN_BATCH per run;
//     AI_SCREEN_SCOPE=flagged limits it to articles the triage flagged;
//  3. the run is resumable: articles already analysed are skipped, so each later run
//     (re-import, or "Continue screening") takes the next batch.
// It never uses the rule-based engine, so no weak analysis is stored in place of a real one.

export const AI_SCREEN_BATCH = Math.max(1, Number(process.env.AI_SCREEN_BATCH ?? 10) || 10);
export const SCREEN_ALL = (process.env.AI_SCREEN_SCOPE ?? "all") !== "flagged";

export type ScreenResult = {
  versionId: number;
  total: number;
  analysedBefore: number;
  analysedNow: number;
  failed: number;
  /** Unanalysed articles eligible for the AI in this run (all in scope, or only triage-flagged). */
  flagged: number;
  stopped: "complete" | "batch_complete" | "daily_limit" | "no_ai_engine" | "repeated_failures" | "out_of_scope";
};

const MAX_CONSECUTIVE_FAILURES = 3;

export async function screenVersion(versionId: number, actorId: string, language: "en" | "fr" = "fr"): Promise<ScreenResult> {
  const conn = await db();
  const total = (await conn.get<{ n: number }>("SELECT COUNT(*) AS n FROM legal_provisions WHERE version_id = ?", versionId))?.n ?? 0;
  const owner = await conn.get<{ document_id: number; is_demo: number }>("SELECT document_id, is_demo FROM document_versions WHERE id = ?", versionId);
  // Illustrative demo versions are never sent to the AI.
  if (!owner || owner.is_demo || !(await documentInScope(owner.document_id))) {
    // Outside Sept 2025 – Nov 2026: no triage, no AI calls.
    return { versionId, total, analysedBefore: 0, analysedNow: 0, failed: 0, flagged: 0, stopped: "out_of_scope" };
  }
  await triageVersion(versionId);
  const pending = await conn.all<{ id: number; score: number }>(
    `SELECT p.id, COALESCE(t.score, 0) AS score FROM legal_provisions p
     LEFT JOIN triage_results t ON t.provision_id = p.id
     WHERE p.version_id = ? AND NOT EXISTS (SELECT 1 FROM legal_analyses a WHERE a.provision_id = p.id)
     ORDER BY COALESCE(t.score, 0) DESC, p.position`, versionId);
  // Default: every unscreened article in scope goes to the AI, in batches, highest triage score first.
  // AI_SCREEN_SCOPE=flagged limits it to articles the triage flagged.
  const flagged = SCREEN_ALL ? pending : pending.filter((p) => p.score >= FLAG_SCORE);
  const batch = flagged.slice(0, AI_SCREEN_BATCH);

  const result: ScreenResult = {
    versionId, total, analysedBefore: total - pending.length, analysedNow: 0, failed: 0, flagged: flagged.length, stopped: "complete",
  };
  if (flagged.length === 0) {
    // nothing flagged by triage: nothing to send to the AI
  } else if (!mistralConfigured()) {
    result.stopped = "no_ai_engine";
  } else {
    let consecutiveFailures = 0;
    let stoppedEarly = false;
    for (const p of batch) {
      try {
        const id = await runAnalysis(p.id, actorId, language, { aiOnly: true });
        if (id === null) { result.stopped = "daily_limit"; stoppedEarly = true; break; }
        result.analysedNow++;
        consecutiveFailures = 0;
      } catch {
        result.failed++;
        consecutiveFailures++;
        if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) { result.stopped = "repeated_failures"; stoppedEarly = true; break; }
      }
    }
    if (!stoppedEarly && flagged.length > batch.length) result.stopped = "batch_complete";
  }

  await audit(conn, actorId, "screen.run", "document_version", versionId, { ...result, batchSize: AI_SCREEN_BATCH });
  return result;
}
