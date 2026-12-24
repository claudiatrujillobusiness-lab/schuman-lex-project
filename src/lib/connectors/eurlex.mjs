// Connector: EUR-Lex official texts through the Publications Office Cellar REST API.
// Resource: https://publications.europa.eu/resource/celex/{CELEX}
// No key is needed. Reuse of EU documents is allowed with the source acknowledged
// (Commission Decision 2011/833/EU).
import { createHash } from "node:crypto";

export const CELLAR = "https://publications.europa.eu/resource/celex/";
const USER_AGENT = "Schuman Lex prototype (EU open data reuse)";

export function eurLexUrl(celex) {
  return `https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:${celex}`;
}

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", ndash: "–", mdash: "—" };

/** Plain text from an XHTML or HTML document: one line per paragraph, entities decoded. */
export function htmlToText(html) {
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|table|blockquote)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === "#") {
        const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return NAMED[e.toLowerCase()] ?? m;
    });
  return body
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** Official English text of an act, with the checksum of the downloaded document. */
export async function fetchOfficialText(celex) {
  for (const accept of ["application/xhtml+xml", "text/html"]) {
    const res = await fetch(CELLAR + encodeURIComponent(celex), {
      headers: { Accept: accept, "Accept-Language": "en", "User-Agent": USER_AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) continue;
    const raw = await res.text();
    if (raw.length < 1000) continue;
    const text = htmlToText(raw);
    return {
      celex,
      url: eurLexUrl(celex),
      format: accept,
      sha256: createHash("sha256").update(raw).digest("hex"),
      text,
      fetched_at: new Date().toISOString(),
    };
  }
  throw new Error(`No EUR-Lex text available for ${celex}`);
}
