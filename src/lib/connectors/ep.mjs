// Connector: European Parliament Open Data API v2 (procedure status only).
// Read-only. Used on request, one procedure per call, and results are cached in the database.
// The API gives the procedure's stages and activities, committees and roles. It does not give
// the legal text, which comes from EUR-Lex.
// Spec: https://data.europarl.europa.eu/api/v2 (rate limit: 500 requests per endpoint per 5 minutes).

export const EP_BASE = "https://data.europarl.europa.eu/api/v2";
const USER_AGENT = "SchumanLex-prototype-1.0";

/** "2026/0286(COD)" or "2026-0286" -> "2026-0286". Returns null when the reference is not valid. */
export function processIdOf(ref) {
  const m = String(ref ?? "").trim().match(/^(\d{4})[\/-](\d{4})(?:\([A-Z]+\))?$/);
  return m ? `${m[1]}-${m[2]}` : null;
}

const STAGE_LABEL = {
  RDG1: "Première lecture", RDG2: "Deuxième lecture", RDG3: "Troisième lecture", CNS: "Consultation", CNS_RDG: "Consultation",
};
export function stageLabel(uri) {
  if (!uri) return null;
  const code = String(uri).split("/").pop();
  return STAGE_LABEL[code] ?? code;
}

/** Turns one API record into the summary Schuman Lex shows. Pure function, testable offline. */
export function summarise(record, { from, to }) {
  const events = (record.consists_of ?? []).map((e) => ({
    date: e.activity_date ?? null,
    activity: String(e.had_activity_type ?? "").split("/").pop() || null,
    stage: stageLabel(e.occured_at_stage),
  })).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const dates = events.map((e) => e.date).filter(Boolean);
  const inScope = dates.some((d) => d >= from && d <= to);
  const committees = [];
  const seen = new Set();
  for (const p of record.had_participation ?? []) {
    const org = p.had_participant_organization?.[0] ?? p.participation_in_name_of ?? null;
    const role = String(p.participation_role ?? "").split("/").pop() || null;
    if (!org) continue;
    const key = `${org}|${role}`;
    if (seen.has(key)) continue;
    seen.add(key);
    committees.push({ committee: String(org).split("/").pop(), role });
  }
  return {
    process_id: record.process_id,
    label: record.label ?? null,
    type: String(record.process_type ?? "").split("/").pop() || null,
    title_en: record.process_title?.en ?? null,
    title_fr: record.process_title?.fr ?? null,
    current_stage: stageLabel(record.current_stage),
    events,
    committees,
    last_activity: dates.length ? dates[dates.length - 1] : null,
    in_scope: inScope,
  };
}

/** One call for one procedure. Throws on network or HTTP errors. Returns null when the procedure does not exist. */
export async function fetchProcedure(processId) {
  const url = `${EP_BASE}/procedures/${encodeURIComponent(processId)}?format=application/ld+json`;
  const res = await fetch(url, {
    headers: { Accept: "application/ld+json", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Parliament API returned HTTP ${res.status}`);
  const body = await res.json();
  const record = Array.isArray(body.data) ? body.data[0] : body.data;
  return record ?? null;
}
