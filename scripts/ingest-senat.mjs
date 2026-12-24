#!/usr/bin/env node
// Fetches the Senate track of bills that the Assemblée nationale transmitted to the Sénat,
// from the Tricoteuses Parlement API, and writes data/monitor/senat.json.
// Usage: node scripts/ingest-senat.mjs [DOSSIER_UID ...]
import { writeFileSync, mkdirSync } from "node:fs";
import { fetchSenateTrack, TRICOTEUSES_BASE } from "../src/lib/connectors/tricoteuses.mjs";

// Paused for now: Senate data is fetched only when someone asks Schuman Lex for a specific
// Senate text (import by senat.fr URL or Senate UID), never in bulk.
// This exits before touching data/monitor/senat.json, so the stored Senate track is kept.
console.log("Senate fetching is paused (on request only). Nothing was fetched and data/monitor/senat.json was not changed.");
process.exit(0);

const DEFAULT = ["DLR5L17N54629"]; // Projet de loi de finances pour 2027 (AN dossier, Senate signet pjlf2027)
const uids = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT;

const tracks = [];
for (const uid of uids) {
  try {
    const t = await fetchSenateTrack(uid);
    if (!t) { console.log(`${uid}: no Senate track`); continue; }
    tracks.push(t);
    console.log(`${uid}: Senate ${t.senat_signet ?? "—"} · ${t.steps.length} Senate step(s)`);
  } catch (e) {
    console.error(`SKIPPED ${uid}: ${e.message}`);
  }
}

mkdirSync(new URL("../data/monitor/", import.meta.url), { recursive: true });
writeFileSync(
  new URL("../data/monitor/senat.json", import.meta.url),
  JSON.stringify({ source: "Tricoteuses Parlement API (Sénat data)", source_url: `${TRICOTEUSES_BASE}/senat`, licence: "Etalab 2.0", generated_at: new Date().toISOString(), tracks }, null, 2) + "\n",
);
console.log(`Wrote ${tracks.length} Senate track(s) to data/monitor/senat.json`);
