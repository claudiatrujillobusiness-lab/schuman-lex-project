import "server-only";
import { db } from "./db";
import type { Retrieval } from "./retrieval";
import type { SourcePack } from "./analysis/pack";

const J = <T,>(s: string) => JSON.parse(s) as T;

/** Present only in public-demo snapshots (written by scripts/make-public-snapshot.mjs). */
export async function snapshotInfo(): Promise<{ created_at: string; analyses: string } | null> {
  try {
    const rows = await (await db()).all<{ key: string; value: string }>("SELECT key, value FROM snapshot_meta");
    const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return { created_at: m.created_at, analyses: m.analyses };
  } catch {
    return null;
  }
}

export type DossierRow = {
  id: number; dossier_ref: string; title: string; short_title: string | null; legislature: string | null; status: string;
  source_url: string | null; chamber?: string; created_at: string; documents: number; provisions: number; analyses: number; pending: number; latest_date: string | null;
};

export async function listDossiers(q?: string): Promise<DossierRow[]> {
  const like = q ? `%${q}%` : null;
  return (await db()).all<DossierRow>(`
    SELECT ld.*, COUNT(DISTINCT d.id) AS documents,
      (SELECT COUNT(*) FROM legal_provisions p JOIN document_versions v ON v.id = p.version_id JOIN legal_documents d2 ON d2.id = v.document_id
         WHERE d2.dossier_id = ld.id AND v.version_number = (SELECT MAX(version_number) FROM document_versions WHERE document_id = d2.id)) AS provisions,
      (SELECT COUNT(*) FROM legal_analyses a JOIN legal_provisions p ON p.id = a.provision_id JOIN document_versions v ON v.id = p.version_id JOIN legal_documents d3 ON d3.id = v.document_id WHERE d3.dossier_id = ld.id) AS analyses,
      (SELECT COUNT(*) FROM legal_analyses a JOIN legal_provisions p ON p.id = a.provision_id JOIN document_versions v ON v.id = p.version_id JOIN legal_documents d4 ON d4.id = v.document_id WHERE d4.dossier_id = ld.id AND a.status = 'screened') AS pending,
      MAX(d.publication_date) AS latest_date
    FROM legislative_dossiers ld LEFT JOIN legal_documents d ON d.dossier_id = ld.id
    WHERE (? IS NULL OR ld.title LIKE ? OR ld.short_title LIKE ? OR ld.dossier_ref LIKE ? OR d.uid LIKE ? OR d.number LIKE ?)
    GROUP BY ld.id ORDER BY latest_date DESC, ld.id DESC`, like, like, like, like, like, like);
}

export async function getDossier(id: number) {
  const conn = await db();
  const dossier = await conn.get<DossierRow>("SELECT * FROM legislative_dossiers WHERE id = ?", id);
  if (!dossier) return null;
  const documents = await conn.all<DocumentRow>("SELECT * FROM legal_documents WHERE dossier_id = ? ORDER BY publication_date, id", id);
  return { dossier, documents: await Promise.all(documents.map(async (d) => ({ ...d, versions: await listVersions(d.id) }))) };
}

export type TricoteusesStep = {
  uid: string; date: string | null; chamber: string | null; label: string; adoption: boolean | null;
  conseil: { number: string; year: number | null; decision: string | null; reason: string | null; url: string | null } | null;
};
export type TricoteusesRecord = {
  document_uid: string; dossier_uid: string; dossier_number: string | null; dossier_title: string | null; procedure: string | null;
  dossier_status: string | null; deposited_on: string | null; last_act_on: string | null; dossier_url: string;
  senat_signet: string | null; senat_url: string | null; steps: TricoteusesStep[]; fetched_at: string;
};

/** Procedural history of a bill document from the Tricoteuses Parlement API (null if not imported). */
export async function getTricoteusesRecord(documentUid: string): Promise<TricoteusesRecord | null> {
  const row = await (await db()).get<Omit<TricoteusesRecord, "steps"> & { steps: string }>(
    "SELECT document_uid, dossier_uid, dossier_number, dossier_title, procedure, dossier_status, deposited_on, last_act_on, dossier_url, senat_signet, senat_url, steps, fetched_at FROM tricoteuses_records WHERE document_uid = ?",
    documentUid,
  );
  if (!row) return null;
  return { ...row, steps: J<TricoteusesStep[]>(row.steps) };
}

export type DocumentRow = { id: number; dossier_id: number; uid: string; source_id: string; document_type: string; title: string; number: string | null; publication_date: string | null; url: string | null; memorandum: string | null };
export type VersionRow = { id: number; document_id: number; version_number: number; label: string; effective_date: string | null; checksum: string; source_url: string | null; is_demo: number; collected_at: string };

export async function listVersions(documentId: number) {
  return (await db()).all<VersionRow>("SELECT id, document_id, version_number, label, effective_date, checksum, source_url, is_demo, collected_at FROM document_versions WHERE document_id = ? ORDER BY version_number", documentId);
}

export type ProvisionRow = { id: number; version_id: number; article_number: string; label: string; heading: string | null; text: string; position: number };

export async function listProvisions(versionId: number) {
  return (await db()).all<ProvisionRow & { last_class: string | null; last_status: string | null; triage_score: number | null; triage_signals: string | null }>(`SELECT p.*, (SELECT a.overall_classification FROM legal_analyses a WHERE a.provision_id = p.id ORDER BY a.id DESC LIMIT 1) AS last_class,
      (SELECT a.status FROM legal_analyses a WHERE a.provision_id = p.id ORDER BY a.id DESC LIMIT 1) AS last_status,
      (SELECT t.score FROM triage_results t WHERE t.provision_id = p.id) AS triage_score,
      (SELECT t.signals FROM triage_results t WHERE t.provision_id = p.id) AS triage_signals
    FROM legal_provisions p WHERE version_id = ? ORDER BY position`, versionId);
}

export async function getProvision(id: number) {
  return (await db()).get<ProvisionRow & {
    version_number: number; version_label: string; is_demo: number; document_id: number; collected_at: string; version_source: string | null;
    doc_title: string; uid: string; doc_url: string | null; document_type: string; memorandum: string | null; dossier_id: number; dossier_title: string | null; latest_version: number;
  }>(`SELECT p.*, v.version_number, v.label AS version_label, v.is_demo, v.document_id, v.collected_at, v.source_url AS version_source,
      d.title AS doc_title, d.uid, d.url AS doc_url, d.document_type, d.memorandum, d.dossier_id, ld.short_title AS dossier_title,
      (SELECT MAX(version_number) FROM document_versions WHERE document_id = v.document_id) AS latest_version
    FROM legal_provisions p JOIN document_versions v ON v.id = p.version_id JOIN legal_documents d ON d.id = v.document_id
    JOIN legislative_dossiers ld ON ld.id = d.dossier_id WHERE p.id = ?`, id);
}

export type AnalysisRow = {
  id: number; provision_id: number; status: string; overall_classification: string; summary: string; legal_concepts: string[]; limitations: string[];
  retrieval: Retrieval; source_pack: SourcePack | null; source_pack_hash: string | null; engine: string; model_version: string | null; language: string;
  created_by: string; created_by_name: string | null; created_at: string;
};
export type FindingRow = {
  id: number; reference_id: string; reference_label: string | null; reference_text: string | null; reference_url: string | null; classification: string; relationship: string;
  category: string | null; principle: string; reasoning: string; arguments_conflict: string[]; arguments_compatibility: string[]; missing_safeguards: string[];
  questions: string[]; decisions: string[]; verification_status: string; verification_notes: string[];
  evidence: { id: number; source_kind: string; source_id: string; quotation: string; location: string | null; verified: number; note: string | null }[];
};

type RawAnalysis = Record<string, unknown>;
function hydrateAnalysis(r: RawAnalysis): AnalysisRow {
  return {
    ...(r as unknown as AnalysisRow),
    legal_concepts: J(r.legal_concepts as string),
    limitations: J(r.limitations as string),
    retrieval: J(r.retrieval as string),
    source_pack: r.source_pack ? J<SourcePack>(r.source_pack as string) : null,
  };
}

export async function listAnalyses(provisionId: number): Promise<AnalysisRow[]> {
  const rows = await (await db()).all<RawAnalysis>(`SELECT a.*, u.display_name AS created_by_name FROM legal_analyses a LEFT JOIN users u ON u.id = a.created_by WHERE provision_id = ? ORDER BY a.id DESC`, provisionId);
  return rows.map(hydrateAnalysis);
}

export async function getAnalysis(id: number) {
  const conn = await db();
  const r = await conn.get<RawAnalysis>(`SELECT a.*, u.display_name AS created_by_name FROM legal_analyses a LEFT JOIN users u ON u.id = a.created_by WHERE a.id = ?`, id);
  if (!r) return null;
  const analysis = hydrateAnalysis(r);
  const rawFindings = await conn.all<RawAnalysis>(`SELECT f.*, c.label AS reference_label, c.text AS reference_text, c.url AS reference_url FROM analysis_findings f
      LEFT JOIN constitutional_references c ON c.id = f.reference_id WHERE analysis_id = ? ORDER BY position`, id);
  const findings: FindingRow[] = [];
  for (const f of rawFindings) {
    findings.push({
      ...(f as unknown as FindingRow),
      arguments_conflict: J<string[]>(f.arguments_conflict as string), arguments_compatibility: J<string[]>(f.arguments_compatibility as string),
      missing_safeguards: J<string[]>(f.missing_safeguards as string), questions: J<string[]>(f.questions as string), decisions: J<string[]>(f.decisions as string),
      verification_notes: J<string[]>(f.verification_notes as string),
      evidence: await conn.all<FindingRow["evidence"][number]>("SELECT * FROM analysis_evidence WHERE finding_id = ? ORDER BY id", f.id as number),
    });
  }
  const reviews = await conn.all<{ id: number; review_status: string; comments: string | null; reviewed_at: string; display_name: string | null }>(
    `SELECT h.id, h.review_status, h.comments, h.reviewed_at, COALESCE(h.reviewer_name, u.display_name) AS display_name
     FROM human_reviews h LEFT JOIN users u ON u.id = h.reviewer_id WHERE analysis_id = ? ORDER BY h.id DESC`, id);
  const runs = await conn.all<{ engine: string; model: string | null; status: string; input_tokens: number | null; output_tokens: number | null; duration_ms: number; error: string | null }>(
    "SELECT * FROM model_runs WHERE analysis_id = ? ORDER BY id", id);
  return { analysis, findings, reviews, runs };
}

export async function reviewQueue() {
  return (await db()).all<{ id: number; status: string; overall_classification: string; created_at: string; engine: string; provision_id: number; label: string; doc_title: string; dossier_id: number; number: string | null; version_number: number; findings: number; analysis_summary: string | null }>(
    `SELECT a.id, a.status, a.overall_classification, a.created_at, a.engine, p.id AS provision_id, p.label, d.title AS doc_title, d.dossier_id, d.number, v.version_number, a.summary AS analysis_summary,
      (SELECT COUNT(*) FROM analysis_findings f WHERE f.analysis_id = a.id) AS findings
    FROM legal_analyses a JOIN legal_provisions p ON p.id = a.provision_id JOIN document_versions v ON v.id = p.version_id JOIN legal_documents d ON d.id = v.document_id
    ORDER BY CASE a.status WHEN 'screened' THEN 0 WHEN 'verification_failed' THEN 1 WHEN 'changes_required' THEN 2 ELSE 3 END, a.id DESC`);
}

export async function stats() {
  const conn = await db();
  const n = async (sql: string) => (await conn.get<{ n: number }>(sql))?.n ?? 0;
  return {
    dossiers: await n("SELECT COUNT(*) AS n FROM legislative_dossiers WHERE tracked = 1"),
    pending: await n("SELECT COUNT(*) AS n FROM legal_analyses WHERE status = 'screened'"),
    analyses: await n("SELECT COUNT(*) AS n FROM legal_analyses"),
    validated: await n("SELECT COUNT(*) AS n FROM legal_analyses WHERE status = 'approved'"),
    references: await n("SELECT COUNT(*) AS n FROM constitutional_references"),
    decisions: await n("SELECT COUNT(*) AS n FROM court_decisions"),
    versions: await n("SELECT COUNT(*) AS n FROM document_versions"),
  };
}

export async function recentActivity(limit = 8) {
  return (await db()).all<{ id: number; at: string; action: string; entity: string | null; entity_id: string | null; details: string | null; display_name: string | null; hash: string; prev_hash: string | null }>(
    `SELECT l.*, u.display_name FROM audit_logs l LEFT JOIN users u ON u.id = l.actor_id ORDER BY l.id DESC LIMIT ?`, limit);
}

export async function listReferences() {
  return (await db()).all<{ id: string; instrument_id: string; instrument: string; instrument_short: string; article: string; label: string; section: string | null; text: string; url: string; version_note: string | null; retrieved_at: string; checksum: string }>(
    "SELECT * FROM constitutional_references ORDER BY CASE instrument_id WHEN 'C1958' THEN 0 WHEN 'DDHC' THEN 1 WHEN 'P1946' THEN 2 ELSE 3 END, position");
}

export async function listDecisions() {
  const rows = await (await db()).all<Record<string, unknown>>("SELECT id, number, title, decision_date, decision_type, law_title, outcome, topics, url, retrieved_at, length(full_text) AS size FROM court_decisions ORDER BY decision_date DESC");
  return rows.map((d) => ({ ...(d as { id: string; number: string; title: string; decision_date: string | null; decision_type: string; law_title: string | null; outcome: string | null; url: string; retrieved_at: string; size: number }), topics: J<string[]>(d.topics as string) }));
}

export async function getDecision(id: string) {
  const d = await (await db()).get<Record<string, unknown>>("SELECT * FROM court_decisions WHERE id = ?", id);
  if (!d) return null;
  return { ...(d as { id: string; title: string; decision_date: string | null; decision_type: string; law_title: string | null; outcome: string | null; url: string; retrieved_at: string; checksum: string; full_text: string }), topics: J<string[]>(d.topics as string) };
}

/** The stored EU procedure status (see the EU procedure check), if it has been checked. */
export type EuAnalysisRow = {
  id: number; celex: string; instrument_title: string; relation: string; classification: string;
  summary: string; reasoning: string | null; evidence: string; verified: number; limitations: string; created_at: string;
};

/** Stored EU frame analysis (EUR-Lex) of a dossier, latest run first. */
export async function listEuAnalyses(dossierId: number): Promise<EuAnalysisRow[]> {
  return (await db()).all<EuAnalysisRow>(
    "SELECT id, celex, instrument_title, relation, classification, summary, reasoning, evidence, verified, limitations, created_at FROM eu_analyses WHERE dossier_id = ? ORDER BY id DESC", dossierId);
}

export type EuInstrumentRow = { celex: string; instrument_title: string; relation: string; classification: string };
export type EuComparisonRow = {
  dossierId: number; title: string; shortTitle: string | null; dossierRef: string;
  instruments: EuInstrumentRow[]; pending: boolean;
};

/** Law-by-law comparison against EU law (EUR-Lex): which EU instruments cover the same topic.
 *  The 2027 finance bill is excluded (owner decision). */
export async function euComparison(): Promise<EuComparisonRow[]> {
  const rows = await (await db()).all<{
    dossier_id: number; title: string; short_title: string | null; dossier_ref: string;
    celex: string | null; instrument_title: string | null; relation: string | null; classification: string | null;
  }>(
    `SELECT d.id AS dossier_id, d.title, d.short_title, d.dossier_ref,
            e.celex, e.instrument_title, e.relation, e.classification
     FROM legislative_dossiers d
     JOIN legal_documents doc ON doc.dossier_id = d.id AND doc.uid IS NOT NULL
     LEFT JOIN eu_analyses e ON e.dossier_id = d.id
       AND e.version_id = (SELECT MAX(v2.id) FROM document_versions v2 JOIN legal_documents d2 ON d2.id = v2.document_id WHERE d2.dossier_id = d.id)
     ORDER BY d.id, e.id`);
  const byDossier = new Map<number, EuComparisonRow>();
  for (const r of rows) {
    let entry = byDossier.get(r.dossier_id);
    if (!entry) {
      entry = { dossierId: r.dossier_id, title: r.title, shortTitle: r.short_title, dossierRef: r.dossier_ref, instruments: [], pending: false };
      byDossier.set(r.dossier_id, entry);
    }
    if (r.celex && r.instrument_title && !entry.instruments.some((i) => i.celex === r.celex)) {
      entry.instruments.push({ celex: r.celex, instrument_title: r.instrument_title, relation: r.relation ?? "insufficient_information", classification: r.classification ?? "insufficient_information" });
    }
  }
  const out = [...byDossier.values()];
  for (const row of out) {
    const excluded = row.dossierRef === "DLR5L17N54629" || /2027/.test(row.title);
    row.pending = !excluded && row.instruments.length === 0;
  }
  return out.filter((row) => !(row.dossierRef === "DLR5L17N54629" || /2027/.test(row.title)));
}

export async function getEuProcedure(processId: string) {
  return (await db()).get<{ summary: string; fetched_at: string; in_scope: number }>(
    "SELECT summary, fetched_at, in_scope FROM eu_procedures WHERE process_id = ?", processId);
}

/** The traffic light of each tracked bill, computed from its latest analyses (see billLight). */
export async function dossierLights() {
  const rows = await (await db()).all<{ dossier_id: number; title: string; short_title: string | null; dossier_ref: string; last_class: string | null }>(
    `SELECT ld.id AS dossier_id, ld.title, ld.short_title, ld.dossier_ref,
      (SELECT a.overall_classification FROM legal_analyses a WHERE a.provision_id = p.id ORDER BY a.id DESC LIMIT 1) AS last_class
     FROM legislative_dossiers ld
     JOIN legal_documents d ON d.dossier_id = ld.id
     JOIN document_versions v ON v.document_id = d.id AND v.is_demo = 0
       AND v.version_number = (SELECT MAX(version_number) FROM document_versions WHERE document_id = d.id AND is_demo = 0)
     JOIN legal_provisions p ON p.version_id = v.id
     ORDER BY ld.id, p.position`);
  const byDossier = new Map<number, { id: number; title: string; short_title: string | null; dossier_ref: string; classes: (string | null)[] }>();
  for (const r of rows) {
    const g = byDossier.get(r.dossier_id) ?? { id: r.dossier_id, title: r.title, short_title: r.short_title, dossier_ref: r.dossier_ref, classes: [] };
    g.classes.push(r.last_class);
    byDossier.set(r.dossier_id, g);
  }
  return [...byDossier.values()];
}

