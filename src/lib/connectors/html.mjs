// Minimal, dependency-free HTML helpers for the official-source connectors.
// The official pages (conseil-constitutionnel.fr, assemblee-nationale.fr) are
// treated as untrusted data: we only extract text, never execute anything.
import { createHash } from "node:crypto";

const NAMED = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’",
  lsquo: "‘", rdquo: "”", ldquo: "“", laquo: "«", raquo: "»", ndash: "–",
  mdash: "—", hellip: "…", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à",
  acirc: "â", ccedil: "ç", ocirc: "ô", ucirc: "û", ugrave: "ù", icirc: "î",
  iuml: "ï", euml: "ë", Eacute: "É", oelig: "œ", deg: "°", shy: "",
};

export function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, n) => (n in NAMED ? NAMED[n] : m));
}

/** Normalise whitespace the same way everywhere, so quotation checks are stable. */
export function normalizeText(s) {
  return s
    .replace(/[   ]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** Inline-aware text extraction: block tags become line breaks, inline tags vanish. */
export function htmlToText(html) {
  const t = html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(p|div|h[1-6]|li|tr|table|section|article|header|footer|blockquote)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return normalizeText(decodeEntities(t));
}

export function sha256(s) {
  return createHash("sha256").update(s).digest("hex");
}

export async function fetchOfficial(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "SchumanLex-prototype/0.1 (parliamentary research prototype)" },
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return await res.text();
}
