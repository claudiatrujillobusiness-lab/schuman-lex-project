#!/usr/bin/env node
// Checks every EU quotation in data/eu/comparison.json against the saved excerpt it cites.
// A quotation passes only if it appears word for word in that file (whitespace and
// typographic quote marks are normalised; nothing else is).
// Usage: node scripts/verify-eu.mjs   (exits 1 if any quotation fails)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(fs.readFileSync(path.join(projectRoot, "data/eu/comparison.json"), "utf8"));

const norm = (s) => s
  .replace(/[‘’ʼ]/g, "'")
  .replace(/[“”]/g, '"')
  .replace(/ /g, " ")
  .replace(/\s+/g, " ")
  .trim();

let checked = 0;
let failed = 0;
for (const [uid, bill] of Object.entries(data.bills)) {
  for (const stage of ["in_force", "procedure", "proposal"]) {
    for (const item of bill[stage] ?? []) {
      checked++;
      const file = path.join(projectRoot, item.source);
      if (!fs.existsSync(file)) { failed++; console.log(`FAIL ${uid} ${stage}: missing source ${item.source}`); continue; }
      const text = norm(fs.readFileSync(file, "utf8"));
      if (!text.includes(norm(item.quote))) {
        failed++;
        console.log(`FAIL ${uid} ${stage} (${item.instrument}): quotation not found in ${item.source}`);
        console.log(`     "${item.quote}"`);
      } else {
        console.log(`ok   ${uid} ${stage}: ${item.location}`);
      }
    }
  }
}
console.log(`\n${checked - failed} of ${checked} quotations verified.`);
if (failed) process.exit(1);
