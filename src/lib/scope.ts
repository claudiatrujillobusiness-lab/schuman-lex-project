import "server-only";
import { db } from "./db";
import { SCOPE_FROM, SCOPE_TO } from "./scope-dates";

// Scope of the analysis: Assemblée nationale and Sénat bills (projets et propositions de loi)
// that were tabled or discussed between 1 September 2025 and 30 November 2026. Outside this
// scope nothing is triaged, screened or refreshed, to limit API calls and cost.
// Senate data is fetched only on request: when someone imports or refreshes a specific Senate
// text. Search and the ingest scripts do not call for Senate material.

export { SCOPE_FROM, SCOPE_TO } from "./scope-dates";

export function inScopeDate(d: string | null | undefined): boolean {
  if (!d) return false;
  const day = d.slice(0, 10);
  return day >= SCOPE_FROM && day <= SCOPE_TO;
}

/** True when the document was tabled, or had parliamentary activity (Tricoteuses), within the scope window. */
export async function documentInScope(documentId: number): Promise<boolean> {
  const row = await (await db()).get<{ ok: number }>(
    `SELECT 1 AS ok FROM legal_documents d
     WHERE d.id = ? AND (
       substr(d.publication_date, 1, 10) BETWEEN ? AND ?
       OR EXISTS (SELECT 1 FROM document_versions v WHERE v.document_id = d.id AND substr(v.effective_date, 1, 10) BETWEEN ? AND ?)
       OR EXISTS (SELECT 1 FROM tricoteuses_records t WHERE t.document_uid = d.uid AND substr(t.last_act_on, 1, 10) BETWEEN ? AND ?)
     )`,
    documentId, SCOPE_FROM, SCOPE_TO, SCOPE_FROM, SCOPE_TO, SCOPE_FROM, SCOPE_TO);
  return !!row;
}
