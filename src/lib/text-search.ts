import "server-only";
import { db } from "./db";
import { fold } from "./text";
import demo from "../../data/demo/loi-2026-813.json";

// Plain-text search over the texts Schuman Lex holds: every dossier, its texts and their articles.
// Read-only: no analysis runs from a search. (The BM25 passage search for analysis is in search.ts.)
// Matching ignores case and accents, so "reseaux" finds "réseaux". The laws listed in Reports are
// all dossiers in the database, so they are all reachable from here.
const LIMIT = 25;

export type DossierHit = { id: number; title: string; short_title: string | null; dossier_ref: string };
export type DocumentHit = { id: number; dossier_id: number; title: string; uid: string; document_type: string };
export type ProvisionHit = { id: number; label: string; text: string; document_id: number; dossier_id: number; document_title: string; illustrative: number };
export type DemoHit = { title: string; href: string };

const norm = (s: string | null | undefined) => fold(s ?? "").replace(/\s+/g, " ");

/** Every dossier, in the order the Reports page lists them. Used when the search box is empty. */
export async function browseDossiers(): Promise<DossierHit[]> {
  return (await db()).all<DossierHit>("SELECT id, title, short_title, dossier_ref FROM legislative_dossiers ORDER BY id");
}

export async function searchTexts(q: string) {
  const needle = norm(q);
  const conn = await db();
  // Illustrative demo versions are searched too, but are labelled as fictitious in the results.
  const [dossiers, documents, provisions] = await Promise.all([
    browseDossiers(),
    conn.all<DocumentHit>("SELECT id, dossier_id, title, uid, document_type FROM legal_documents ORDER BY id"),
    conn.all<ProvisionHit>(
      `SELECT p.id, p.label, p.text, d.id AS document_id, d.dossier_id, d.title AS document_title, v.is_demo AS illustrative
       FROM legal_provisions p
       JOIN document_versions v ON v.id = p.version_id
       JOIN legal_documents d ON d.id = v.document_id
       WHERE (v.is_demo = 0 AND v.version_number = (SELECT MAX(version_number) FROM document_versions WHERE document_id = d.id AND is_demo = 0))
          OR v.is_demo = 1
       ORDER BY d.id, v.is_demo, p.position`,
    ),
  ]);
  const demoText = [demo.title, demo.shortTitle, demo.aim?.summary].join(" ");
  const demonstrations: DemoHit[] = norm(demoText).includes(needle) ? [{ title: demo.shortTitle, href: "/demo" }] : [];
  return {
    demonstrations,
    dossiers: dossiers.filter((d) => [d.title, d.short_title, d.dossier_ref].some((f) => norm(f).includes(needle))).slice(0, LIMIT),
    documents: documents.filter((d) => [d.title, d.uid].some((f) => norm(f).includes(needle))).slice(0, LIMIT),
    provisions: provisions.filter((p) => norm(p.text).includes(needle)).slice(0, LIMIT),
  };
}
