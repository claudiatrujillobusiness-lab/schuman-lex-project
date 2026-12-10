#!/usr/bin/env node
// Connector: Constitutional Council decisions from conseil-constitutionnel.fr.
// Prototype seed = a curated list of landmark decisions. The production
// connector would read the CONSTIT open dataset (data.gouv.fr) instead.
// Usage: node scripts/ingest-decisions.mjs [extra paths like 2023/2023850DC]
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { fetchOfficial, htmlToText, sha256, decodeEntities } from "../src/lib/connectors/html.mjs";

const SEED = [
  "1971/7144DC", "1982/81132DC", "2004/2004496DC", "2008/2008564DC", "2009/2009580DC",
  "2010/201014_22QPC", "2012/2012652DC", "2013/2013669DC", "2015/2015713DC", "2016/2016536QPC",
  "2018/2018717_718QPC", "2018/2018765DC", "2020/2019823QPC", "2020/2020800DC", "2020/2020801DC",
  "2023/2023850DC",
];
const paths = [...new Set([...SEED, ...process.argv.slice(2)])];
const target = new URL("../data/corpus/decisions.json", import.meta.url);
const existing = existsSync(target) ? JSON.parse(readFileSync(target, "utf8")).decisions : [];
const byId = new Map(existing.map((d) => [d.path, d]));

const MONTHS = { janvier: 1, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, août: 8, septembre: 9, octobre: 10, novembre: 11, décembre: 12 };

for (const path of paths) {
  const url = `https://www.conseil-constitutionnel.fr/decision/${path}.htm`;
  try {
    const html = await fetchOfficial(url);
    const h1 = decodeEntities((html.match(/<h1 class="title">([^<]+)<\/h1>/) || [])[1] || "").trim();
    const field = (name) => htmlToText((html.match(new RegExp(`field--name-${name}[^>]*>([\\s\\S]*?)<\\/div>`)) || [])[1] || "");
    const m = h1.match(/n°\s*([\d\-\/ ]+(?:DC|QPC|L|FNR|LP|ELEC|AN|SEN|PDR|REF|LOM|I|D|ORGA)) du (\d{1,2})(?:er)? (\S+) (\d{4})/);
    const date = m ? `${m[4]}-${String(MONTHS[m[3]] || 0).padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
    const rubriques = [...html.matchAll(/class="abstrat-item--rubrique"[^>]*>([^<]+)</g)].map((r) => decodeEntities(r[1]).replace(/^[\d.]+\s*/, "").trim());
    const full = html.indexOf("node--view-mode-full");
    const from = html.indexOf("</aside>", full);
    const body = htmlToText(html.slice(from, html.indexOf("</article>", from)));
    const text = body.slice(Math.max(0, body.search(/LE CONSEIL CONSTITUTIONNEL|Le Conseil constitutionnel a été saisi/)));
    byId.set(path, {
      path, id: m ? m[1].replace(/\s+/g, " ").trim() : path, title: h1, date,
      law_title: field("field-titre-complet"), outcome: field("field-solution-normalisee"),
      decision_type: /QPC/.test(path) ? "QPC" : /DC/.test(path) ? "DC" : "Autre",
      topics: [...new Set(rubriques)], url, retrieved_at: new Date().toISOString(), checksum: sha256(html), text,
    });
    console.log(`${h1} – ${field("field-solution-normalisee")} (${text.length} chars, ${rubriques.length} topics)`);
  } catch (e) {
    console.error(`SKIPPED ${url}: ${e.message}`);
  }
}
const decisions = [...byId.values()].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
writeFileSync(target, JSON.stringify({ generated_at: new Date().toISOString(), source: "Conseil constitutionnel", decisions }, null, 2));
console.log(`Wrote ${decisions.length} decisions to data/corpus/decisions.json`);
