import "server-only";
import { db } from "./db";
import { getAnalysis, getDossier, listProvisions } from "./queries";

/** Collects, for each article of each document's latest official version, the most relevant analysis. */
export async function buildReport(dossierId: number, opts: { approvedOnly: boolean }) {
  const data = await getDossier(dossierId);
  if (!data) return null;
  const conn = await db();
  const items = [];
  for (const doc of data.documents) {
    // Latest official version; demo versions are only used to illustrate comparison.
    const latest = [...doc.versions].reverse().find((v) => !v.is_demo) ?? doc.versions[doc.versions.length - 1];
    if (!latest) continue;
    for (const p of await listProvisions(latest.id)) {
      const ids = await conn.all<{ id: number; status: string }>(
        `SELECT id, status FROM legal_analyses WHERE provision_id = ? ORDER BY CASE status WHEN 'approved' THEN 0 WHEN 'screened' THEN 1 ELSE 2 END, id DESC`, p.id);
      const pick = ids.find((a) => !opts.approvedOnly || a.status === "approved" || a.status === "screened");
      items.push({ doc, version: latest, provision: p, detail: pick ? await getAnalysis(pick.id) : null });
    }
  }
  return { ...data, items };
}

export function csvEscape(v: unknown) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
