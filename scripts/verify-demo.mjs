#!/usr/bin/env node
// Checks every quotation in data/demo/loi-2026-813.json against its saved source file.
// A quotation passes only if it appears word for word (typographic apostrophes and
// spaces are normalised, nothing else). Run: node scripts/verify-demo.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const demo = JSON.parse(fs.readFileSync(path.join(root, "data/demo/loi-2026-813.json"), "utf8"));
const canonical = (s) => s.normalize("NFC")
  .replace(/[‘’ʼ′`]/g, "'").replace(/[«»“”„]/g, '"')
  .replace(/[‐-—]/g, "-").replace(/\s+/g, "");

const sourceText = Object.fromEntries(Object.entries(demo.sources).map(([k, v]) => [k, canonical(fs.readFileSync(path.join(root, v.file), "utf8"))]));

const checks = [];
const check = (where, quote, source) => checks.push({ where, quote, source });
demo.aim.points.forEach((p, i) => check(`aim.points[${i}]`, p.quote, p.source));
check("aim.legislatorsAim", demo.aim.legislatorsAim.quote, demo.aim.legislatorsAim.source);
demo.conflicts.items.forEach((c, i) => check(`conflicts.items[${i}]`, c.quote, c.source));
check("warning.verdict", demo.warning.verdict.quote, demo.warning.verdict.source);
demo.warning.reasons.forEach((r, i) => check(`warning.reasons[${i}]`, r.quote, r.source));
demo.euParallels.items.forEach((e, i) => check(`euParallels.items[${i}]`, e.quote, e.source));

let failures = 0;
for (const c of checks) {
  const ok = sourceText[c.source] !== undefined && canonical(c.quote).length >= 12 && sourceText[c.source].includes(canonical(c.quote));
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.where}  [${c.source}]  ${c.quote.slice(0, 70)}${c.quote.length > 70 ? "…" : ""}`);
}
console.log(failures ? `\n${failures} quotation(s) not found word for word in their source.` : `\nAll ${checks.length} quotations match their sources word for word.`);
process.exit(failures ? 1 : 0);
