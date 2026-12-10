#!/usr/bin/env node
// Snapshot a few real Assemblée nationale bills into data/seed/an-bills.json
// so the prototype has live-looking data on first start (no network needed).
// Usage: node scripts/ingest-an.mjs [UID or text URL ...]
import { writeFileSync, mkdirSync } from "node:fs";
import { fetchAnText } from "../src/lib/connectors/an.mjs";

const DEFAULT = ["PIONANR5L17B3461", "PIONANR5L17B3463", "PIONANR5L17B3456", "PIONANR5L17B3454"];
const inputs = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT;
const bills = [];
for (const input of inputs) {
  try {
    const b = await fetchAnText(input);
    bills.push(b);
    console.log(`${b.uid}: ${b.title} — ${b.articles.length} article(s): ${b.articles.map((a) => a.label).join(", ")}`);
  } catch (e) {
    console.error(`SKIPPED ${input}: ${e.message}`);
  }
}
mkdirSync(new URL("../data/seed/", import.meta.url), { recursive: true });
writeFileSync(new URL("../data/seed/an-bills.json", import.meta.url), JSON.stringify({ generated_at: new Date().toISOString(), bills }, null, 2));
console.log(`Wrote ${bills.length} bills to data/seed/an-bills.json`);
