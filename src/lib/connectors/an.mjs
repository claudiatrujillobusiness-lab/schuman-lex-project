// Connector: Assemblée nationale open data (bills, proposals, adopted texts).
// Accepts a text page URL (…/dyn/17/textes/l17b3461_proposition-loi) or a
// document UID (PIONANR5L17B3461). Uses the official open-data endpoints:
//   /dyn/opendata/{UID}.json  – metadata
//   /dyn/docs/{UID}.raw       – full text (HTML)
import { fetchOfficial, htmlToText, sha256 } from "./html.mjs";

const AN = "https://www.assemblee-nationale.fr";
const UID_RE = /\b((?:PION|PRJL|TAP|TA|PNRE|RION|ACIN|AVIS|RAPP)[A-Z]{0,3}ANR5L\d{2}B[A-Z0-9]+)\b/;

export async function resolveUid(input) {
  const s = String(input).trim();
  const direct = s.match(UID_RE);
  if (direct && !/^https?:/.test(s)) return direct[1];
  if (!/^https:\/\/(www\.)?assemblee-nationale\.fr\//.test(s)) {
    throw new Error("Please give an assemblee-nationale.fr text URL or a document UID such as PIONANR5L17B3461.");
  }
  const page = await fetchOfficial(s);
  const m = page.match(/\/dyn\/opendata\/([A-Z0-9]+)\.json/);
  if (!m) throw new Error("No open-data document found on that page.");
  return m[1];
}

const ARTICLE_HEAD = /^(Article\s+(?:unique|premier|1er|\d+(?:er)?)(?:\s+(?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies))?(?:\s*\([^)]*\))?)\s*\.?$/i;
// Finance bills put the title on the heading line: "ARTICLE 1 : Autorisation de percevoir…", "ARTICLE liminaire : …".
const ARTICLE_TITLED = /^(ARTICLE|Article)\s+(liminaire|unique|premier|1er|\d+(?:er)?)(?:\s+(?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies))?\s*:\s*(.+)$/;

/** Split a legislative text into articles. Works on official texts and pasted text. */
const BARE_TITLED = /^(ARTICLE|Article)\s+(liminaire|unique|premier|1er|\d+(?:er)?)(?:\s+(?:bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies))?\s*(?::\s*:?\s*(.*))?$/;

/**
 * Finance-bill layout: the enacting terms start after "Décrète", each article is
 * "ARTICLE N :" (title on the same or next line), its exposé des motifs sits between
 * articles, and the annexes (États A to G, Annexes) come after the last article.
 */
function splitTitledArticles(lines) {
  const decree = lines.findIndex((l) => /^Décrète/i.test(l));
  const articles = [];
  let current = null;
  let heading = null;
  let skipping = false;
  for (const line of lines.slice(decree >= 0 ? decree + 1 : 0)) {
    if (/^–\s*\d+\s*–$/.test(line)) continue;
    if (current && /^(Etat|ETAT|ÉTAT|Annexe|ANNEXE)\s/.test(line)) break;
    if (/^Exposé (général )?des motifs$/i.test(line)) { skipping = true; continue; }
    if (/^(PREMI[ÈE]RE|SECONDE) PARTIE\b|^TITRE\b|^(CHAPITRE|SECTION)\b/i.test(line) && line.length < 160) {
      heading = line;
      skipping = false;
      continue;
    }
    const m = line.match(BARE_TITLED);
    if (m) {
      skipping = false;
      const label = `Article ${m[2]}`;
      current = { label, number: normalizeArticleNumber(label), heading, lines: m[3] ? [m[3].trim()] : [] };
      articles.push(current);
      continue;
    }
    if (current && !skipping) current.lines.push(line);
  }
  return articles
    .map((a, i) => ({ number: a.number, label: a.label, heading: a.heading, position: i + 1, text: a.lines.join("\n") }))
    .filter((a) => a.text.length > 0);
}

export function splitArticles(text) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.some((l) => BARE_TITLED.test(l) && /:/.test(l) && /^(ARTICLE)\s/.test(l))) return splitTitledArticles(lines);
  // The enacting terms ("dispositif") start at the first article heading that
  // follows the explanatory memorandum, if there is one.
  let start = 0;
  const motifs = lines.findIndex((l) => /^EXPOS[ÉE] DES MOTIFS$/i.test(l));
  if (motifs >= 0) {
    const firstAfter = lines.findIndex((l, i) => i > motifs && ARTICLE_HEAD.test(l));
    if (firstAfter >= 0) start = firstAfter;
  }
  const articles = [];
  let current = null;
  let heading = null;
  for (const line of lines.slice(start)) {
    if (/^–\s*\d+\s*–$/.test(line)) continue; // page markers
    if (current && /^\[\d+\]\s/.test(line)) break; // footnotes close the document
    if (/^(TITRE|CHAPITRE|SECTION)\b/i.test(line) && line.length < 160) { heading = line; continue; }
    const m = line.match(ARTICLE_HEAD);
    if (m) {
      current = { label: m[1].replace(/\s+/g, " "), number: normalizeArticleNumber(m[1]), heading, lines: [] };
      articles.push(current);
      continue;
    }
    const t = line.match(ARTICLE_TITLED);
    if (t) {
      const label = `Article ${t[2]}`;
      current = { label, number: normalizeArticleNumber(label), heading, lines: [t[3].trim()] };
      articles.push(current);
      continue;
    }
    if (current) current.lines.push(line);
  }
  return articles
    .map((a, i) => ({ number: a.number, label: a.label, heading: a.heading, position: i + 1, text: a.lines.join("\n") }))
    .filter((a) => a.text.length > 0);
}

export function normalizeArticleNumber(label) {
  const s = label.toLowerCase().replace(/^article\s+/, "").replace(/\(.*\)/, "").trim();
  if (s === "unique") return "unique";
  if (s === "premier" || s === "1er") return "1";
  return s.replace(/er\b/, "").replace(/\s+/g, " ");
}

export function memorandumOf(text) {
  const i = text.search(/\nEXPOS[ÉE] DES MOTIFS\n/i);
  if (i < 0) return null;
  const rest = text.slice(i);
  const end = rest.search(/\n(proposition de loi|projet de loi)\n/i);
  return (end > 0 ? rest.slice(0, end) : rest).replace(/^\nEXPOS[ÉE] DES MOTIFS\n/i, "").trim();
}

export async function fetchAnText(input) {
  const uid = await resolveUid(input);
  const meta = JSON.parse(await fetchOfficial(`${AN}/dyn/opendata/${uid}.json`));
  const rawHtml = await fetchOfficial(`${AN}/dyn/docs/${uid}.raw`);
  const text = htmlToText(rawHtml);
  const legislature = meta.legislature;
  const num = meta.notice?.numNotice;
  return {
    uid,
    legislature,
    number: num,
    document_type: meta.denominationStructurelle || meta.classification?.type?.libelle || "Texte",
    stage: meta.provenance || null,
    title: typeof meta.titres?.titrePrincipal === "string" ? meta.titres.titrePrincipal : uid,
    short_title: typeof meta.titres?.titrePrincipalCourt === "string" ? meta.titres.titrePrincipalCourt : null,
    dossier_ref: meta.dossierRef || null,
    // Adopted texts carry no dépôt date (an empty object), so only keep real strings.
    date_depot: typeof meta.cycleDeVie?.chrono?.dateDepot === "string" ? meta.cycleDeVie.chrono.dateDepot.slice(0, 10) : null,
    page_url: `${AN}/dyn/${legislature}/textes/${uid}`,
    raw_url: `${AN}/dyn/docs/${uid}.raw`,
    checksum: sha256(rawHtml),
    retrieved_at: new Date().toISOString(),
    memorandum: memorandumOf(text),
    articles: splitArticles(text),
    full_text: text,
  };
}
