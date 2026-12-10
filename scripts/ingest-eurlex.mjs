#!/usr/bin/env node
// Downloads the official English text of the EU acts cited in data/eu/comparison.json
// from EUR-Lex (Publications Office Cellar) into data/eu/official/, with checksums.
// Usage: node scripts/ingest-eurlex.mjs [CELEX ...]
import { writeFileSync, mkdirSync } from "node:fs";
import { fetchOfficialText, CELLAR } from "../src/lib/connectors/eurlex.mjs";

const DEFAULT = [
  "32022R2065", // Regulation (EU) 2022/2065, Digital Services Act
  "32014R0598", // Regulation (EU) No 598/2014, noise-related operating restrictions
  "32021H1004", // Council Recommendation (EU) 2021/1004, European Child Guarantee
  "52026DC0539", // Commission Communication COM(2026) 539
];
const celexList = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT;

mkdirSync(new URL("../data/eu/official/", import.meta.url), { recursive: true });
const index = [];
for (const celex of celexList) {
  try {
    const doc = await fetchOfficialText(celex);
    writeFileSync(new URL(`../data/eu/official/${celex}.txt`, import.meta.url), doc.text + "\n");
    index.push({ celex, file: `data/eu/official/${celex}.txt`, url: doc.url, format: doc.format, sha256: doc.sha256, characters: doc.text.length, fetched_at: doc.fetched_at });
    console.log(`${celex}: ${doc.text.length} characters (${doc.format})`);
  } catch (e) {
    console.error(`SKIPPED ${celex}: ${e.message}`);
  }
}
writeFileSync(
  new URL("../data/eu/official/index.json", import.meta.url),
  JSON.stringify({ source: "EUR-Lex (Publications Office Cellar REST API)", source_url: CELLAR, licence: "Commission Decision 2011/833/EU: reuse with source acknowledged", documents: index }, null, 2) + "\n",
);
console.log(`Wrote ${index.length} official text(s) to data/eu/official/`);
