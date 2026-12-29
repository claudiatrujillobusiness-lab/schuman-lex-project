// Generated from the former schema.sql. Kept as a string so it ships inside the server bundle.
export const SCHEMA = `
-- Schuman Lex prototype schema (SQLite; mirrors the PostgreSQL model of spec §5).
-- Every table carries a jurisdiction where relevant so EU / member-state / CA / AU
-- sources can be added later without restructuring (spec §13).
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- Daily count of paid AI analyses (spend limit; see src/lib/analysis/quota.ts).
CREATE TABLE IF NOT EXISTS ai_usage (day TEXT PRIMARY KEY, count INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, institution TEXT NOT NULL, jurisdiction TEXT NOT NULL DEFAULT 'FR',
  base_url TEXT, integration TEXT, status TEXT NOT NULL DEFAULT 'connected', notes TEXT
);

CREATE TABLE IF NOT EXISTS ingestion_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, source_id TEXT NOT NULL REFERENCES sources(id),
  started_at TEXT NOT NULL, finished_at TEXT, status TEXT NOT NULL, items INTEGER DEFAULT 0, message TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, display_name TEXT NOT NULL, role TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS legislative_dossiers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, dossier_ref TEXT UNIQUE, title TEXT NOT NULL, short_title TEXT,
  legislature TEXT, status TEXT NOT NULL DEFAULT 'under_discussion', chamber TEXT NOT NULL DEFAULT 'Assemblée nationale',
  jurisdiction TEXT NOT NULL DEFAULT 'FR', source_url TEXT, tracked INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS legal_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT, dossier_id INTEGER NOT NULL REFERENCES legislative_dossiers(id),
  uid TEXT UNIQUE, source_id TEXT REFERENCES sources(id), document_type TEXT NOT NULL, title TEXT NOT NULL,
  number TEXT, publication_date TEXT, url TEXT, memorandum TEXT, created_at TEXT NOT NULL
);

-- Versions are immutable: a new text is always a new row (spec §5.3).
CREATE TABLE IF NOT EXISTS document_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL REFERENCES legal_documents(id),
  version_number INTEGER NOT NULL, label TEXT NOT NULL, effective_date TEXT, checksum TEXT NOT NULL,
  source_url TEXT, raw_text TEXT NOT NULL, is_demo INTEGER NOT NULL DEFAULT 0, collected_at TEXT NOT NULL,
  UNIQUE (document_id, version_number)
);
CREATE TRIGGER IF NOT EXISTS versions_immutable BEFORE UPDATE OF raw_text, checksum ON document_versions
BEGIN SELECT RAISE(ABORT, 'document versions are immutable'); END;

CREATE TABLE IF NOT EXISTS legal_provisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, version_id INTEGER NOT NULL REFERENCES document_versions(id),
  article_number TEXT NOT NULL, label TEXT NOT NULL, heading TEXT, text TEXT NOT NULL, position INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS constitutional_references (
  id TEXT PRIMARY KEY, instrument_id TEXT NOT NULL, instrument TEXT NOT NULL, instrument_short TEXT NOT NULL,
  article TEXT NOT NULL, label TEXT NOT NULL, section TEXT, text TEXT NOT NULL, position INTEGER NOT NULL,
  jurisdiction TEXT NOT NULL DEFAULT 'FR', url TEXT NOT NULL, version_note TEXT, valid_from TEXT, valid_to TEXT,
  retrieved_at TEXT NOT NULL, checksum TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS court_decisions (
  id TEXT PRIMARY KEY, number TEXT NOT NULL, title TEXT NOT NULL, decision_date TEXT, decision_type TEXT NOT NULL,
  court TEXT NOT NULL DEFAULT 'Conseil constitutionnel', jurisdiction TEXT NOT NULL DEFAULT 'FR',
  law_title TEXT, outcome TEXT, topics TEXT NOT NULL DEFAULT '[]', full_text TEXT NOT NULL, url TEXT NOT NULL,
  retrieved_at TEXT NOT NULL, checksum TEXT NOT NULL
);

-- Searchable passages (constitutional articles + decision paragraphs); indexed in memory by src/lib/search.ts.
CREATE TABLE IF NOT EXISTS legal_chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, ref_id TEXT NOT NULL, position INTEGER NOT NULL, text TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS legal_analyses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, provision_id INTEGER NOT NULL REFERENCES legal_provisions(id),
  status TEXT NOT NULL, overall_classification TEXT NOT NULL, summary TEXT NOT NULL,
  legal_concepts TEXT NOT NULL DEFAULT '[]', limitations TEXT NOT NULL DEFAULT '[]', retrieval TEXT NOT NULL DEFAULT '[]',
  source_pack TEXT, source_pack_hash TEXT,
  engine TEXT NOT NULL, model_version TEXT, language TEXT NOT NULL DEFAULT 'en',
  created_by TEXT REFERENCES users(id), created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS analysis_findings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, analysis_id INTEGER NOT NULL REFERENCES legal_analyses(id),
  reference_id TEXT NOT NULL, classification TEXT NOT NULL, relationship TEXT NOT NULL, category TEXT,
  principle TEXT NOT NULL, reasoning TEXT NOT NULL,
  arguments_conflict TEXT NOT NULL DEFAULT '[]', arguments_compatibility TEXT NOT NULL DEFAULT '[]',
  missing_safeguards TEXT NOT NULL DEFAULT '[]', questions TEXT NOT NULL DEFAULT '[]', decisions TEXT NOT NULL DEFAULT '[]',
  verification_status TEXT NOT NULL, verification_notes TEXT NOT NULL DEFAULT '[]', position INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS analysis_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT, finding_id INTEGER NOT NULL REFERENCES analysis_findings(id),
  source_kind TEXT NOT NULL, source_id TEXT NOT NULL, quotation TEXT NOT NULL, location TEXT,
  verified INTEGER NOT NULL, note TEXT
);

CREATE TABLE IF NOT EXISTS human_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT, analysis_id INTEGER NOT NULL REFERENCES legal_analyses(id),
  reviewer_id TEXT NOT NULL REFERENCES users(id), reviewer_name TEXT, review_status TEXT NOT NULL, comments TEXT, reviewed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS model_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, analysis_id INTEGER REFERENCES legal_analyses(id), provision_id INTEGER,
  engine TEXT NOT NULL, model TEXT, status TEXT NOT NULL, input_tokens INTEGER, output_tokens INTEGER,
  duration_ms INTEGER, error TEXT, created_at TEXT NOT NULL
);

-- Append-only activity log (spec §9.1 "tamper-evident"): each row hashes the previous one.
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor_id TEXT, action TEXT NOT NULL,
  entity TEXT, entity_id TEXT, details TEXT, prev_hash TEXT, hash TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;

-- Procedural facts from the Tricoteuses Parlement API: one row per bill document, replaced on each import.
CREATE TABLE IF NOT EXISTS tricoteuses_records (
  document_uid TEXT PRIMARY KEY, dossier_uid TEXT, dossier_number TEXT, dossier_title TEXT, procedure TEXT,
  dossier_status TEXT, deposited_on TEXT, last_act_on TEXT, dossier_url TEXT, senat_signet TEXT, senat_url TEXT,
  steps TEXT NOT NULL, fetched_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_docs_dossier ON legal_documents(dossier_id);
CREATE INDEX IF NOT EXISTS idx_versions_doc ON document_versions(document_id);
CREATE INDEX IF NOT EXISTS idx_prov_version ON legal_provisions(version_id);
CREATE INDEX IF NOT EXISTS idx_analyses_prov ON legal_analyses(provision_id);
CREATE INDEX IF NOT EXISTS idx_findings_analysis ON analysis_findings(analysis_id);
CREATE INDEX IF NOT EXISTS idx_evidence_finding ON analysis_evidence(finding_id);
CREATE INDEX IF NOT EXISTS idx_chunks_ref ON legal_chunks(ref_id);

-- Free keyword triage (no AI): ranks articles by how strongly they touch rights.
-- Kept apart from legal_analyses: a triage score is not an analysis.
CREATE TABLE IF NOT EXISTS triage_results (
  provision_id INTEGER PRIMARY KEY REFERENCES legal_provisions(id),
  version_id INTEGER NOT NULL REFERENCES document_versions(id),
  score INTEGER NOT NULL, signals TEXT NOT NULL DEFAULT '[]', triaged_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_triage_version ON triage_results(version_id, score);

-- EU frame analysis (EUR-Lex): dossier-level screening of a French law against
-- the EU legal order (directives, regulations, treaties, Charter), grounded in
-- the official EUR-Lex text fetched through the Cellar connector.
CREATE TABLE IF NOT EXISTS eu_analyses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dossier_id INTEGER NOT NULL REFERENCES legislative_dossiers(id),
  version_id INTEGER NOT NULL REFERENCES document_versions(id),
  celex TEXT NOT NULL,
  instrument_title TEXT NOT NULL,
  relation TEXT NOT NULL,
  classification TEXT NOT NULL,
  summary TEXT NOT NULL,
  reasoning TEXT,
  evidence TEXT NOT NULL DEFAULT '[]',
  verified INTEGER NOT NULL DEFAULT 0,
  engine TEXT NOT NULL,
  model_version TEXT,
  limitations TEXT NOT NULL DEFAULT '[]',
  created_by TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(dossier_id, version_id, celex)
);
CREATE INDEX IF NOT EXISTS idx_eu_analyses_dossier ON eu_analyses(dossier_id);

-- EU procedure status from the European Parliament Open Data API, stored on request (see connectors/ep.mjs).
CREATE TABLE IF NOT EXISTS eu_procedures (
  process_id TEXT PRIMARY KEY, label TEXT, title_en TEXT, title_fr TEXT, procedure_type TEXT,
  current_stage TEXT, in_scope INTEGER NOT NULL, summary TEXT NOT NULL, fetched_at TEXT NOT NULL
);
`;
