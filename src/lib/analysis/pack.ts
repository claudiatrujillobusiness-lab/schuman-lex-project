import { createHash } from "node:crypto";
import type { Retrieval } from "../retrieval";

// The source pack is the complete, exact material given to the reasoning
// engine for one analysis — nothing else is sent. Verification checks the
// output against this pack only (not against the wider database), and the
// pack is stored with the analysis so anyone can see what the AI read.

export type SourcePack = {
  provision: { label: string; text: string };
  document_title: string;
  memorandum: string | null;
  references: { id: string; label: string; instrument: string; text: string; url: string }[];
  decisions: { id: string; date: string | null; outcome: string | null; law_title: string | null; url: string; passages: string[] }[];
};

export const MEMORANDUM_LIMIT = 6000;

export function buildPack(input: { provisionLabel: string; provisionText: string; documentTitle: string; memorandum: string | null; retrieval: Retrieval }): SourcePack {
  return {
    provision: { label: input.provisionLabel, text: input.provisionText },
    document_title: input.documentTitle,
    memorandum: input.memorandum ? input.memorandum.slice(0, MEMORANDUM_LIMIT) : null,
    references: input.retrieval.constitution.map((r) => ({ id: r.id, label: r.label, instrument: r.instrument, text: r.text, url: r.url })),
    decisions: input.retrieval.decisions.map((d) => ({ id: d.id, date: d.date, outcome: d.outcome, law_title: d.law_title, url: d.url, passages: d.passages.map((p) => p.text) })),
  };
}

/** Every piece of text in the pack, joined — used to resolve citations made in prose. */
export function packText(pack: SourcePack): string {
  return [
    pack.provision.text, pack.memorandum ?? "", pack.document_title,
    ...pack.references.map((r) => `${r.label}\n${r.text}`),
    ...pack.decisions.flatMap((d) => [d.id, d.law_title ?? "", ...d.passages]),
  ].join("\n");
}

export function packHash(pack: SourcePack): string {
  return createHash("sha256").update(JSON.stringify(pack)).digest("hex");
}
