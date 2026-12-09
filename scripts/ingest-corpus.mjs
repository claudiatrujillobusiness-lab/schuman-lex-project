#!/usr/bin/env node
// Connector: French "bloc de constitutionnalité" from conseil-constitutionnel.fr.
// Writes data/corpus/bloc.json — one record per article / alinéa, with the
// source URL, checksum of the downloaded page and retrieval date (spec §4.2).
import { writeFileSync, mkdirSync } from "node:fs";
import { fetchOfficial, htmlToText, sha256, decodeEntities } from "../src/lib/connectors/html.mjs";

const BASE = "https://www.conseil-constitutionnel.fr/le-bloc-de-constitutionnalite/";
const INSTRUMENTS = [
  { id: "C1958", name: "Constitution du 4 octobre 1958", short: "Constitution 1958", slug: "texte-integral-de-la-constitution-du-4-octobre-1958-en-vigueur", mode: "headings" },
  { id: "DDHC", name: "Déclaration des Droits de l'Homme et du Citoyen de 1789", short: "DDHC 1789", slug: "declaration-des-droits-de-l-homme-et-du-citoyen-de-1789", mode: "headings" },
  { id: "P1946", name: "Préambule de la Constitution du 27 octobre 1946", short: "Préambule 1946", slug: "preambule-de-la-constitution-du-27-octobre-1946", mode: "numbered" },
  { id: "CE2004", name: "Charte de l'environnement de 2004", short: "Charte de l'environnement", slug: "charte-de-l-environnement-de-2004", mode: "headings" },
];

function mainContent(html) {
  // The sidebar (<aside>) holds the table of contents and "related content"
  // articles; the legal text starts right after it.
  const full = html.indexOf("node--view-mode-full");
  const aside = html.indexOf("</aside>", full);
  const from = aside > 0 ? aside : full;
  const end = html.indexOf("</article>", from);
  return html.slice(from, end > 0 ? end : undefined);
}

function articleNumber(summary) {
  // "ARTICLE PREMIER." | "Article 1er" | "ARTICLE 88-1." -> "1", "88-1"
  const s = summary.replace(/\.$/, "").trim();
  if (/premier|1er/i.test(s)) return "1";
  const m = s.match(/article\s+([0-9]+(?:-[0-9]+)?)/i);
  return m ? m[1] : null;
}

function parseHeadings(inst, html) {
  const body = mainContent(html);
  const re = /<h([23])[^>]*data-summary="([^"]*)"[^>]*>[\s\S]*?<\/h\1>/gi;
  const marks = [];
  let m;
  while ((m = re.exec(body))) marks.push({ level: m[1], summary: decodeEntities(m[2]), at: m.index, end: re.lastIndex });
  const provisions = [];
  let section = null;
  const pushIntro = (text) => {
    if (!text) return;
    const label = inst.id === "CE2004" ? "Considérants" : "Préambule";
    provisions.push({ id: `${inst.id}-preambule`, article: label, label: `${label} – ${inst.short}`, section: null, text });
  };
  const intro = htmlToText(body.slice(0, marks[0]?.at ?? body.length))
    .split("\n").filter((l) => !/^(Texte intégral|Vers |Page$|Share|Partager|Copier|Imprimer|Télécharger)/.test(l)).join("\n");
  if (inst.id === "CE2004") pushIntro(intro);
  marks.forEach((mk, i) => {
    const text = htmlToText(body.slice(mk.end, marks[i + 1]?.at ?? body.length));
    const num = articleNumber(mk.summary);
    if (num) {
      provisions.push({ id: `${inst.id}-art-${num}`, article: `Article ${num}`, label: `Article ${num} – ${inst.short}`, section, text });
    } else if (/pr[ée]ambule/i.test(mk.summary)) {
      pushIntro(text);
    } else {
      section = mk.summary;
    }
  });
  return provisions.filter((p) => p.text.length > 0);
}

function parseNumbered(inst, html) {
  const body = mainContent(html);
  const re = /<p[^>]*>\s*<strong>\s*(\d+)\s*\.?\s*<\/strong>\s*\.?([\s\S]*?)<\/p>/gi;
  const provisions = [];
  let m;
  while ((m = re.exec(body))) {
    const n = m[1];
    provisions.push({ id: `${inst.id}-al-${n}`, article: `Alinéa ${n}`, label: `Alinéa ${n} – ${inst.short}`, section: null, text: htmlToText(m[2]) });
  }
  return provisions;
}

const out = { generated_at: new Date().toISOString(), source: "Conseil constitutionnel – bloc de constitutionnalité", instruments: [] };
for (const inst of INSTRUMENTS) {
  const url = BASE + inst.slug;
  const html = await fetchOfficial(url);
  const provisions = inst.mode === "numbered" ? parseNumbered(inst, html) : parseHeadings(inst, html);
  const version = (htmlToText(html).match(/à jour de la révision constitutionnelle du [^\n.]+/) || [null])[0];
  out.instruments.push({
    id: inst.id, name: inst.name, short: inst.short, url,
    version_note: version, retrieved_at: new Date().toISOString(), checksum: sha256(html), provisions,
  });
  console.log(`${inst.short}: ${provisions.length} provisions`);
}
mkdirSync(new URL("../data/corpus/", import.meta.url), { recursive: true });
writeFileSync(new URL("../data/corpus/bloc.json", import.meta.url), JSON.stringify(out, null, 2));
console.log("Wrote data/corpus/bloc.json");
