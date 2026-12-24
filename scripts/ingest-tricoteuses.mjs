#!/usr/bin/env node
// Fetches the procedural history of each bill from the Tricoteuses Parlement API and
// writes data/tricoteuses/steps.json. The app loads that file into its database at start.
// Usage: node scripts/ingest-tricoteuses.mjs [DOCUMENT_UID ...]
import { writeFileSync, mkdirSync } from "node:fs";
import { fetchDocumentSteps, TRICOTEUSES_BASE } from "../src/lib/connectors/tricoteuses.mjs";

const DEFAULT = ["PIONANR5L17B3461", "PIONANR5L17B3463", "PIONANR5L17B3456", "PIONANR5L17B3454", "PRJLANR5L17B3210"];
const uids = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT;

const records = [];
for (const uid of uids) {
  try {
    const r = await fetchDocumentSteps(uid);
    records.push(r);
    console.log(`${uid}: ${r.dossier_number} · ${r.dossier_status} · ${r.steps.length} step(s)`);
  } catch (e) {
    console.error(`SKIPPED ${uid}: ${e.message}`);
  }
}

mkdirSync(new URL("../data/tricoteuses/", import.meta.url), { recursive: true });
writeFileSync(
  new URL("../data/tricoteuses/steps.json", import.meta.url),
  JSON.stringify({ source: "Tricoteuses Parlement API", source_url: `${TRICOTEUSES_BASE}/docs`, licence: "Etalab 2.0", generated_at: new Date().toISOString(), records }, null, 2) + "\n",
);
console.log(`Wrote ${records.length} record(s) to data/tricoteuses/steps.json`);
