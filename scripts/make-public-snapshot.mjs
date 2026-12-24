#!/usr/bin/env node
// Builds the read-only database for the public demo from your working database.
// Keeps:   official texts, constitutional corpus, decisions, and ONLY analyses a
//          legal adviser approved (with their findings, evidence and review).
// Removes: drafts / rejected / unverified analyses, pasted working texts and
//          pasted versions (they may be unpublished drafts), AI run records,
//          and the internal activity log (replaced by one "snapshot" entry).
// Usage: npm run demo:snapshot [-- --from data/schuman-lex.db --to data/public/schuman-lex-public.db]
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; };
const from = path.resolve(projectRoot, arg("from", "data/schuman-lex.db"));
const to = path.resolve(projectRoot, arg("to", "data/public/schuman-lex-public.db"));
if (!fs.existsSync(from)) { console.error(`Working database not found: ${from}`); process.exit(1); }

fs.mkdirSync(path.dirname(to), { recursive: true });
for (const f of [to, `${to}-wal`, `${to}-shm`, `${to}-journal`]) fs.rmSync(f, { force: true });
const src = new DatabaseSync(from, { readOnly: true });
src.exec(`VACUUM INTO '${to.replace(/'/g, "''")}'`);
src.close();

const db = new DatabaseSync(to);
db.exec("PRAGMA journal_mode = DELETE;");
const n = (sql, ...p) => db.prepare(sql).get(...p).n;
const before = { analyses: n("SELECT COUNT(*) n FROM legal_analyses"), documents: n("SELECT COUNT(*) n FROM legal_documents") };

db.exec("BEGIN");
// 1. Pasted material: whole pasted documents and pasted versions of official documents.
db.exec(`CREATE TEMP TABLE drop_versions AS SELECT v.id FROM document_versions v JOIN legal_documents d ON d.id = v.document_id
  WHERE d.uid LIKE 'LOCAL-%' OR (v.source_url IS NULL AND v.is_demo = 0)`);
db.exec(`CREATE TEMP TABLE drop_provisions AS SELECT id FROM legal_provisions WHERE version_id IN (SELECT id FROM drop_versions)`);
// 2. Analyses: keep only approved ones on kept provisions.
// Only the newest analysis of each provision is published; older ones (for example the English
// analyses replaced by the French re-run) are superseded and dropped.
db.exec(`CREATE TEMP TABLE drop_analyses AS SELECT id FROM legal_analyses WHERE status NOT IN ('approved', 'screened') OR provision_id IN (SELECT id FROM drop_provisions)
  OR id < (SELECT MAX(b.id) FROM legal_analyses b WHERE b.provision_id = legal_analyses.provision_id)`);
db.exec(`DELETE FROM analysis_evidence WHERE finding_id IN (SELECT id FROM analysis_findings WHERE analysis_id IN (SELECT id FROM drop_analyses))`);
db.exec(`DELETE FROM analysis_findings WHERE analysis_id IN (SELECT id FROM drop_analyses)`);
db.exec(`DELETE FROM human_reviews WHERE analysis_id IN (SELECT id FROM drop_analyses)`);
db.exec(`DELETE FROM model_runs`); // AI run records reference analyses, so they go first
db.exec(`DELETE FROM legal_analyses WHERE id IN (SELECT id FROM drop_analyses)`);
db.exec(`DELETE FROM legal_provisions WHERE id IN (SELECT id FROM drop_provisions)`);
db.exec(`DELETE FROM document_versions WHERE id IN (SELECT id FROM drop_versions)`);
db.exec(`DELETE FROM legal_documents WHERE id NOT IN (SELECT DISTINCT document_id FROM document_versions)`);
db.exec(`DELETE FROM legislative_dossiers WHERE id NOT IN (SELECT DISTINCT dossier_id FROM legal_documents)`);
db.exec(`DELETE FROM ingestion_jobs WHERE status <> 'succeeded'`);
// 3. Internal activity log → one public entry (the log is append-only in the app; this is a new file).
db.exec("DROP TRIGGER IF EXISTS audit_no_update; DROP TRIGGER IF EXISTS audit_no_delete;");
db.exec("DELETE FROM audit_logs");
const at = new Date().toISOString();
const kept = n("SELECT COUNT(*) n FROM legal_analyses");
const details = JSON.stringify({ approved_analyses: kept, source_sha256: createHash("sha256").update(fs.readFileSync(from)).digest("hex") });
const hash = createHash("sha256").update(["", at, "", "snapshot.public_created", "", "", details].join("|")).digest("hex");
db.prepare("INSERT INTO audit_logs (at, actor_id, action, entity, entity_id, details, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?)")
  .run(at, null, "snapshot.public_created", null, null, details, null, hash);
db.exec("CREATE TABLE snapshot_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
db.prepare("INSERT INTO snapshot_meta VALUES (?,?), (?,?)").run("created_at", at, "analyses", String(kept));
db.exec("COMMIT");
db.exec("VACUUM");
db.close();

const size = (fs.statSync(to).size / 1e6).toFixed(1);
console.log(`Public snapshot written: ${path.relative(projectRoot, to)} (${size} MB)`);
console.log(`  analyses kept (approved): ${kept} of ${before.analyses}`);
console.log(`  documents kept (official): ${new DatabaseSync(to, { readOnly: true }).prepare("SELECT COUNT(*) n FROM legal_documents").get().n} of ${before.documents}`);
if (kept === 0) console.log("  Note: no approved analyses yet — the public demo will show texts and sources only.");
