// EU procedure status: one shared path for the on-request check (server action) and the
// automatic refresh when the stored status is stale. Data source: European Parliament Open
// Data API v2 (see connectors/ep.mjs); the legal text itself comes from EUR-Lex.
import { db, now } from "@/lib/db";
import { fetchProcedure, summarise } from "@/lib/connectors/ep.mjs";
import { EU_FROM, EU_TO } from "@/lib/scope-dates";
import { getEuProcedure } from "@/lib/queries";

/** A stored status older than this is refreshed automatically on the next page view. */
export const EU_PROCEDURE_STALE_MS = 7 * 24 * 60 * 60 * 1000;

export function isEuProcedureStale(fetchedAt: string): boolean {
  const t = Date.parse(fetchedAt);
  return Number.isNaN(t) || Date.now() - t > EU_PROCEDURE_STALE_MS;
}

/** Fetches one procedure from the Parliament API and stores it. Returns the stored row, or null on failure. */
export async function refreshEuProcedure(processId: string) {
  let record: Awaited<ReturnType<typeof fetchProcedure>>;
  try {
    record = await fetchProcedure(processId);
  } catch {
    return null; // network or HTTP error: keep any stored data
  }
  if (!record) return null;
  const summary = summarise(record, { from: EU_FROM, to: EU_TO });
  const conn = await db();
  await conn.run(
    `INSERT INTO eu_procedures (process_id, label, title_en, title_fr, procedure_type, current_stage, in_scope, summary, fetched_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(process_id) DO UPDATE SET label = excluded.label, title_en = excluded.title_en, title_fr = excluded.title_fr,
       procedure_type = excluded.procedure_type, current_stage = excluded.current_stage, in_scope = excluded.in_scope,
       summary = excluded.summary, fetched_at = excluded.fetched_at`,
    processId, summary.label, summary.title_en, summary.title_fr, summary.type, summary.current_stage,
    summary.in_scope ? 1 : 0, JSON.stringify(summary), now());
  return getEuProcedure(processId);
}
