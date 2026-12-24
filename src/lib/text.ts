// Text utilities shared by retrieval and verification.

/** Lowercase, strip diacritics — for search and keyword matching. */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Canonical form used to check that a quotation is an exact excerpt of its
 * source: typographic variants (’ vs ', « vs ", non-breaking hyphens/spaces)
 * and whitespace are neutralised; every other character must match.
 */
export function canonical(s: string): string {
  return s
    .normalize("NFC")
    .replace(/[‘’ʼ′`]/g, "'")
    .replace(/[«»“”„]/g, '"')
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/\s+/g, "");
}

export function isExactExcerpt(quotation: string, source: string): boolean {
  const q = canonical(quotation).replace(/^\.\.\.|\.\.\.$/g, "");
  if (q.length < 12) return false;
  return canonical(source).includes(q);
}

export function firstSentences(s: string, max = 260): string {
  const flat = s.replace(/\n/g, " ");
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "), cut.lastIndexOf(" : "));
  return end > 60 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(" "));
}

export function excerptAround(text: string, needle: string, radius = 220): string {
  const i = fold(text).indexOf(fold(needle));
  if (i < 0) return firstSentences(text, radius * 2);
  const start = Math.max(0, text.lastIndexOf(" ", Math.max(0, i - radius)) + 1);
  const endIdx = text.indexOf(" ", Math.min(text.length, i + needle.length + radius));
  return text.slice(start, endIdx < 0 ? text.length : endIdx).replace(/\n/g, " ");
}

export function chunkParagraphs(text: string, target = 900): string[] {
  const paras = text.split("\n").map((p) => p.trim()).filter(Boolean);
  const out: string[] = [];
  let buf = "";
  for (const p of paras) {
    if (buf && buf.length + p.length > target) {
      out.push(buf);
      buf = "";
    }
    buf = buf ? `${buf}\n${p}` : p;
  }
  if (buf) out.push(buf);
  return out;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Splits a long text into short paragraphs of about `perParagraph` sentences, so it reads easily. */
export function sentenceParagraphs(text: string, perParagraph = 3): string[] {
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-ZÀ-ÖØ-Ý«])/).map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < sentences.length; i += perParagraph) out.push(sentences.slice(i, i + perParagraph).join(" "));
  return out.length ? out : [text];
}
