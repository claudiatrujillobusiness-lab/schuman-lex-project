import "server-only";
import { db } from "./db";
import { fold } from "./text";

// In-memory BM25 search over legal passages (constitutional articles and
// Constitutional Council decision paragraphs). The corpus is small (~1 MB),
// so it is loaded once per server instance. Same behaviour locally and on
// Turso, without depending on a database full-text extension.

type Doc = { id: number; kind: string; ref_id: string; tf: Map<string, number>; len: number; flat: string };
type Index = { docs: Doc[]; df: Map<string, Map<string, number>>; avg: Map<string, number>; count: Map<string, number> };

/** Accent-folded, punctuation-free form used for both terms and phrases. */
export const flatten = (s: string) => fold(s).replace(/[^a-z0-9]+/g, " ").trim();
const tokens = (s: string) => flatten(s).split(" ").filter((w) => w.length > 1);

type G = typeof globalThis & { __schumanIndex?: Promise<Index> };

function index(): Promise<Index> {
  const g = globalThis as G;
  g.__schumanIndex ??= (async () => {
    const rows = await (await db()).all<{ id: number; kind: string; ref_id: string; text: string }>("SELECT id, kind, ref_id, text FROM legal_chunks");
    const docs: Doc[] = rows.map((r) => {
      const toks = tokens(r.text);
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
      return { id: r.id, kind: r.kind, ref_id: r.ref_id, tf, len: toks.length, flat: ` ${flatten(r.text)} ` };
    });
    const df = new Map<string, Map<string, number>>(), avg = new Map<string, number>(), count = new Map<string, number>();
    for (const d of docs) {
      const m = df.get(d.kind) ?? new Map<string, number>();
      for (const t of d.tf.keys()) m.set(t, (m.get(t) ?? 0) + 1);
      df.set(d.kind, m);
      count.set(d.kind, (count.get(d.kind) ?? 0) + 1);
      avg.set(d.kind, (avg.get(d.kind) ?? 0) + d.len);
    }
    for (const [k, total] of avg) avg.set(k, total / (count.get(k) ?? 1));
    return { docs, df, avg, count };
  })().catch((e) => { g.__schumanIndex = undefined; throw e; });
  return g.__schumanIndex;
}

/** Ranks passages of one kind by BM25 over `terms`, plus a bonus for each exact `phrase` present. */
export async function search(kind: "constitution" | "decision", q: { terms?: string[]; phrases?: string[] }, limit: number) {
  const ix = await index();
  const N = ix.count.get(kind) ?? 0;
  const df = ix.df.get(kind) ?? new Map();
  const avg = ix.avg.get(kind) ?? 1;
  const terms = [...new Set((q.terms ?? []).flatMap(tokens))];
  const phrases = (q.phrases ?? []).map(flatten).filter(Boolean);
  const k1 = 1.2, b = 0.75;
  const out: { chunk_id: number; ref_id: string; score: number }[] = [];
  for (const d of ix.docs) {
    if (d.kind !== kind) continue;
    let s = 0;
    for (const t of terms) {
      const f = d.tf.get(t);
      if (!f) continue;
      const n = df.get(t) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / avg)));
    }
    for (const p of phrases) if (d.flat.includes(` ${p} `)) s += 3;
    if (s > 0) out.push({ chunk_id: d.id, ref_id: d.ref_id, score: s });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
