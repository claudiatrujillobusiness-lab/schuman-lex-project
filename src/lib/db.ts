import "server-only";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { chunkParagraphs } from "./text";
import { isPublicDemo, PUBLIC_DEMO_DB } from "./mode";
import { SCHEMA } from "./schema";

// One async database API, two backends:
//  - SCHUMAN_TURSO_URL (or TURSO_DATABASE_URL) set (online, e.g. Vercel): Turso, a hosted SQLite service.
//    SCHUMAN_TURSO_* is preferred: it is not managed by the Vercel Turso integration.
//  - otherwise: a local SQLite file via Node's built-in node:sqlite
//    (data/schuman-lex.db; read-only snapshot in public-demo mode).
// Same SQL and schema on both.

export type Arg = string | number | bigint | null | Uint8Array;
export type Exec = {
  all<T = Record<string, unknown>>(sql: string, ...args: Arg[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, ...args: Arg[]): Promise<T | undefined>;
  run(sql: string, ...args: Arg[]): Promise<{ lastInsertRowid: number; changes: number }>;
};
export type Db = Exec & {
  backend: "turso" | "local";
  /** Statements run atomically, in order. */
  batch(stmts: { sql: string; args?: Arg[] }[]): Promise<void>;
  /** Interactive write transaction. */
  tx<T>(fn: (t: Exec) => Promise<T>): Promise<T>;
  script(sql: string): Promise<void>;
};

export const now = () => new Date().toISOString();
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

// ---------------------------------------------------------------- backends

async function localDb(file: string, readOnly: boolean): Promise<Db> {
  const { DatabaseSync } = await import("node:sqlite");
  if (!readOnly) fs.mkdirSync(path.dirname(file), { recursive: true });
  const conn = new DatabaseSync(file, { readOnly });
  if (!readOnly) conn.exec("PRAGMA journal_mode = WAL;");
  // node:sqlite rows have a null prototype; copy them so they can cross into Client Components.
  const exec: Exec = {
    async all<T>(sql: string, ...args: Arg[]) { return (conn.prepare(sql).all(...args) as object[]).map((r) => ({ ...r })) as T[]; },
    async get<T>(sql: string, ...args: Arg[]) { const r = conn.prepare(sql).get(...args); return (r ? { ...r } : undefined) as T | undefined; },
    async run(sql: string, ...args: Arg[]) { const r = conn.prepare(sql).run(...args); return { lastInsertRowid: Number(r.lastInsertRowid), changes: Number(r.changes) }; },
  };
  // One connection is shared by the whole process, so transactions are queued one at a time.
  let queue: Promise<unknown> = Promise.resolve();
  const tx = <T,>(fn: (t: Exec) => Promise<T>): Promise<T> => {
    const p = queue.then(async () => {
      conn.exec("BEGIN IMMEDIATE");
      try { const r = await fn(exec); conn.exec("COMMIT"); return r; } catch (e) { conn.exec("ROLLBACK"); throw e; }
    });
    queue = p.catch(() => undefined);
    return p;
  };
  return {
    ...exec, backend: "local", tx,
    async batch(stmts) { await tx(async (t) => { for (const s of stmts) await t.run(s.sql, ...(s.args ?? [])); }); },
    async script(sql) { conn.exec(sql); },
  };
}

async function tursoDb(url: string, authToken: string | undefined): Promise<Db> {
  // The web client is pure JavaScript (HTTP), so it runs on Vercel without native modules.
  const { createClient } = await import("@libsql/client/web");
  const client = createClient({ url, authToken });
  type RS = { columns: string[]; rows: ArrayLike<unknown>[]; lastInsertRowid?: bigint; rowsAffected: number };
  const toObjects = (rs: RS) => rs.rows.map((row) => Object.fromEntries(rs.columns.map((c, i) => [c, row[i]])));
  const make = (ex: (q: { sql: string; args: Arg[] }) => Promise<RS>): Exec => ({
    async all<T>(sql: string, ...args: Arg[]) { return toObjects(await ex({ sql, args })) as T[]; },
    async get<T>(sql: string, ...args: Arg[]) { return toObjects(await ex({ sql, args }))[0] as T | undefined; },
    async run(sql: string, ...args: Arg[]) { const r = await ex({ sql, args }); return { lastInsertRowid: Number(r.lastInsertRowid ?? 0), changes: r.rowsAffected }; },
  });
  const exec = make((q) => client.execute(q) as unknown as Promise<RS>);
  return {
    ...exec, backend: "turso",
    async batch(stmts) { await client.batch(stmts.map((s) => ({ sql: s.sql, args: s.args ?? [] })), "write"); },
    async tx(fn) {
      const t = await client.transaction("write");
      try { const r = await fn(make((q) => t.execute(q) as unknown as Promise<RS>)); await t.commit(); return r; }
      catch (e) { await t.rollback().catch(() => undefined); throw e; }
      finally { t.close(); }
    },
    async script(sql) { await client.executeMultiple(sql); },
  };
}

// ---------------------------------------------------------------- lifecycle

type G = typeof globalThis & { __schumanDb?: Promise<Db> };

export function db(): Promise<Db> {
  const g = globalThis as G;
  g.__schumanDb ??= open().catch((e) => { g.__schumanDb = undefined; throw e; });
  return g.__schumanDb;
}

/** The database address: our own variable first, the integration-era name as a fallback. */
function tursoUrl(): string | undefined {
  return process.env.SCHUMAN_TURSO_URL || process.env.TURSO_DATABASE_URL || undefined;
}

async function open(): Promise<Db> {
  if (isPublicDemo() && !tursoUrl()) {
    const file = process.env.LEX_DB_PATH || path.join(process.cwd(), PUBLIC_DEMO_DB);
    if (!fs.existsSync(file)) throw new Error(`Public demo snapshot not found at ${file}. Run "npm run demo:snapshot" first.`);
    return localDb(file, true);
  }
  // On Vercel the filesystem is temporary: saving to it would silently lose data.
  if (process.env.VERCEL && !tursoUrl()) {
    throw new Error("On Vercel, set SCHUMAN_TURSO_URL and SCHUMAN_TURSO_TOKEN (see README: Online workspace on Vercel).");
  }
  const d = tursoUrl()
    ? await tursoDb(tursoUrl()!, process.env.SCHUMAN_TURSO_TOKEN || process.env.TURSO_AUTH_TOKEN)
    : await localDb(process.env.LEX_DB_PATH || path.join(process.cwd(), "data", "schuman-lex.db"), false);
  await d.script(SCHEMA);
  await migrate(d);
  await ensureSeeded(d);
  await ensureTricoteuses(d);
  return d;
}

type TricoteusesFile = {
  records: {
    document_uid: string; dossier_uid: string; dossier_number: string | null; dossier_title: string | null; procedure: string | null;
    dossier_status: string | null; deposited_on: string | null; last_act_on: string | null; dossier_url: string;
    senat_signet?: string | null; senat_url?: string | null; steps: unknown[]; fetched_at: string;
  }[];
};

/** Loads data/tricoteuses/steps.json (written by scripts/ingest-tricoteuses.mjs). Idempotent. */
async function ensureTricoteuses(d: Db) {
  const file = (await import("../../data/tricoteuses/steps.json")).default as TricoteusesFile;
  await d.run("INSERT OR IGNORE INTO sources (id, name, institution, jurisdiction, base_url, integration, status, notes) VALUES (?,?,?,?,?,?,?,?)",
    "tricoteuses", "Tricoteuses – Parlement API", "Tricoteuses (LegiWatch)", "FR", "https://parlement.tricoteuses.fr/docs",
    "REST API, Etalab 2.0", "connected", "Historique procédural de chaque texte : statut du dossier et étapes législatives, y compris les décisions du Conseil constitutionnel enregistrées à une étape.");
  for (const r of file.records) {
    await d.run(`INSERT OR REPLACE INTO tricoteuses_records (document_uid, dossier_uid, dossier_number, dossier_title, procedure, dossier_status, deposited_on, last_act_on, dossier_url, senat_signet, senat_url, steps, fetched_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      r.document_uid, r.dossier_uid, r.dossier_number, r.dossier_title, r.procedure, r.dossier_status, r.deposited_on, r.last_act_on,
      r.dossier_url, r.senat_signet ?? null, r.senat_url ?? null, JSON.stringify(r.steps), r.fetched_at);
  }
}

/** Additive migrations for databases created by earlier versions. */
async function migrate(d: Db) {
  const cols = async (t: string) => (await d.all<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name);
  const a = await cols("legal_analyses");
  if (!a.includes("source_pack")) await d.run("ALTER TABLE legal_analyses ADD COLUMN source_pack TEXT");
  if (!a.includes("source_pack_hash")) await d.run("ALTER TABLE legal_analyses ADD COLUMN source_pack_hash TEXT");
  if (!(await cols("human_reviews")).includes("reviewer_name")) await d.run("ALTER TABLE human_reviews ADD COLUMN reviewer_name TEXT");
  const tri = await cols("tricoteuses_records");
  if (tri.length && !tri.includes("senat_signet")) await d.run("ALTER TABLE tricoteuses_records ADD COLUMN senat_signet TEXT");
  if (tri.length && !tri.includes("senat_url")) await d.run("ALTER TABLE tricoteuses_records ADD COLUMN senat_url TEXT");
  await d.run("INSERT OR IGNORE INTO users (id, display_name, role) VALUES ('u-workspace', 'Schuman Lex workspace', 'workspace')");
  await d.run("INSERT OR IGNORE INTO sources (id, name, institution, jurisdiction, base_url, integration, status, notes) VALUES (?,?,?,?,?,?,?,?)",
    "senat", "Sénat – Textes législatifs", "Sénat", "FR", "https://www.senat.fr/leg/",
    "Document record from the Tricoteuses Parlement API + official HTML text", "connected",
    "Projets et propositions de loi du Sénat. Import par URL senat.fr ou UID de document du Sénat.");
}

export async function audit(t: Exec, actorId: string | null, action: string, entity: string | null, entityId: string | number | null, details?: unknown) {
  const prev = await t.get<{ hash: string }>("SELECT hash FROM audit_logs ORDER BY id DESC LIMIT 1");
  const at = now();
  const detailStr = details === undefined ? null : JSON.stringify(details);
  const hash = sha256([prev?.hash ?? "", at, actorId ?? "", action, entity ?? "", entityId ?? "", detailStr ?? ""].join("|"));
  await t.run("INSERT INTO audit_logs (at, actor_id, action, entity, entity_id, details, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?)",
    at, actorId, action, entity, entityId === null ? null : String(entityId), detailStr, prev?.hash ?? null, hash);
}

// ---------------------------------------------------------------- legislative texts

export type AnText = {
  uid: string; chamber?: "AN" | "SN"; legislature?: string | null; number?: string; document_type: string; stage?: string | null;
  title: string; short_title?: string | null; dossier_ref?: string | null; date_depot?: string | null;
  page_url?: string | null; raw_url?: string | null; checksum: string; memorandum?: string | null;
  articles: { number: string; label: string; heading?: string | null; position: number; text: string }[];
  full_text: string;
};

/**
 * Store an official (or pasted) text. Creates the dossier and document if
 * needed; adds a new immutable version only when the text changed.
 */
export async function storeText(t: AnText, opts: { sourceId: string; versionLabel?: string; isDemo?: boolean; actorId?: string | null }) {
  return (await db()).tx(async (x) => {
    const ref = t.dossier_ref || `LOCAL-${t.uid}`;
    let dossier = await x.get<{ id: number }>("SELECT id FROM legislative_dossiers WHERE dossier_ref = ?", ref);
    if (!dossier) {
      const r = await x.run(`INSERT INTO legislative_dossiers (dossier_ref, title, short_title, legislature, status, source_url, created_at) VALUES (?,?,?,?,?,?,?)`,
        ref, t.title, t.short_title ?? null, t.legislature ?? null, "under_discussion", t.page_url ?? null, now());
      dossier = { id: r.lastInsertRowid };
    }
    let doc = await x.get<{ id: number }>("SELECT id FROM legal_documents WHERE uid = ?", t.uid);
    if (!doc) {
      const r = await x.run(`INSERT INTO legal_documents (dossier_id, uid, source_id, document_type, title, number, publication_date, url, memorandum, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        dossier.id, t.uid, opts.sourceId, t.document_type, t.title, t.number ?? null, t.date_depot ?? null, t.page_url ?? null, t.memorandum ?? null, now());
      doc = { id: r.lastInsertRowid };
    }
    const latest = await x.get<{ id: number; version_number: number; checksum: string }>(
      "SELECT id, version_number, checksum FROM document_versions WHERE document_id = ? ORDER BY version_number DESC LIMIT 1", doc.id);
    if (latest && latest.checksum === t.checksum) return { dossierId: dossier.id, documentId: doc.id, versionId: latest.id, created: false };
    const vnum = (latest?.version_number ?? 0) + 1;
    const label = opts.versionLabel || (t.stage ? `${t.stage}` : `Version ${vnum}`);
    const v = await x.run(`INSERT INTO document_versions (document_id, version_number, label, effective_date, checksum, source_url, raw_text, is_demo, collected_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      doc.id, vnum, label, t.date_depot ?? null, t.checksum, t.raw_url ?? t.page_url ?? null, t.full_text, opts.isDemo ? 1 : 0, now());
    const versionId = v.lastInsertRowid;
    for (const a of t.articles) {
      await x.run("INSERT INTO legal_provisions (version_id, article_number, label, heading, text, position) VALUES (?,?,?,?,?,?)",
        versionId, a.number, a.label, a.heading ?? null, a.text, a.position);
    }
    await audit(x, opts.actorId ?? null, "text.version_stored", "document_version", versionId, { uid: t.uid, version: vnum, articles: t.articles.length, demo: !!opts.isDemo });
    return { dossierId: dossier.id, documentId: doc.id, versionId, created: true };
  });
}

export async function logIngestion(sourceId: string, status: string, items: number, message: string) {
  const t = now();
  await (await db()).run("INSERT INTO ingestion_jobs (source_id, started_at, finished_at, status, items, message) VALUES (?,?,?,?,?,?)", sourceId, t, t, status, items, message);
}

// ---------------------------------------------------------------- seed
// Idempotent: explicit ids + INSERT OR IGNORE, so a retried or concurrent
// first start can never duplicate rows. A marker row records completion.

type Bloc = { generated_at: string; instruments: { id: string; name: string; short: string; url: string; version_note: string | null; retrieved_at: string; checksum: string; provisions: { id: string; article: string; label: string; section: string | null; text: string }[] }[] };
type Decisions = { generated_at: string; decisions: { id: string; title: string; date: string | null; law_title: string; outcome: string; decision_type: string; topics: string[]; url: string; retrieved_at: string; checksum: string; text: string }[] };

async function ensureSeeded(d: Db) {
  if (await d.get("SELECT 1 FROM app_meta WHERE key = 'seeded'")) return;
  // Databases seeded before the marker existed.
  if (await d.get("SELECT 1 FROM constitutional_references LIMIT 1")) {
    await d.run("INSERT OR IGNORE INTO app_meta (key, value) VALUES ('seeded', ?)", now());
    return;
  }
  await seed(d);
}

export async function seed(d: Db) {
  const bloc = (await import("../../data/corpus/bloc.json")).default as Bloc;
  const dec = (await import("../../data/corpus/decisions.json")).default as Decisions;
  const bills = (await import("../../data/seed/an-bills.json")).default as { generated_at: string; bills: AnText[] };
  const S: { sql: string; args?: Arg[] }[] = [];
  const q = (sql: string, ...args: Arg[]) => S.push({ sql, args });

  const src = "INSERT OR IGNORE INTO sources (id, name, institution, jurisdiction, base_url, integration, status, notes) VALUES (?,?,?,?,?,?,?,?)";
  q(src, "an-opendata", "Assemblée nationale – Open Data", "Assemblée nationale", "FR", "https://www.assemblee-nationale.fr/dyn/opendata/", "JSON metadata + raw text per document", "connected", "Bills, proposals and adopted texts. Import by URL or UID.");
  q(src, "cc-bloc", "Conseil constitutionnel – Bloc de constitutionnalité", "Conseil constitutionnel", "FR", "https://www.conseil-constitutionnel.fr/le-bloc-de-constitutionnalite/", "HTML connector (scripts/ingest-corpus.mjs)", "connected", "Constitution 1958, DDHC 1789, Préambule 1946, Charte de l'environnement 2004.");
  q(src, "cc-decisions", "Conseil constitutionnel – Décisions", "Conseil constitutionnel", "FR", "https://www.conseil-constitutionnel.fr/decisions", "HTML connector (scripts/ingest-decisions.mjs)", "connected", "Prototype: curated landmark decisions. Production: CONSTIT open dataset (data.gouv.fr).");
  q(src, "legifrance", "Légifrance (PISTE API)", "DILA", "FR", "https://piste.gouv.fr", "OAuth API – requires registration", "planned", "Consolidated codes and laws. Needs PISTE credentials (store in a secret manager).");
  q(src, "demo", "Demonstration material", "Schuman Lex", "FR", null, "Generated", "connected", "Versions illustratives clairement signalées, utilisées pour démontrer la comparaison de versions.");
  q(src, "eurlex", "EUR-Lex", "Publications Office of the EU", "EU", "https://eur-lex.europa.eu", "SPARQL / web services", "future", "Phase 2.");
  q(src, "ca-justice", "Justice Laws (Canada)", "Department of Justice Canada", "CA", "https://laws-lois.justice.gc.ca", "XML repository", "future", "Phase 4.");
  q(src, "au-legislation", "Federal Register of Legislation", "Australian Government", "AU", "https://www.legislation.gov.au", "REST API", "future", "Phase 4.");
  q("INSERT OR IGNORE INTO users (id, display_name, role) VALUES ('u-workspace', 'Schuman Lex workspace', 'workspace')");

  let chunkId = 0;
  const chunk = (kind: string, refId: string, texts: string[]) => texts.forEach((txt, i) =>
    q("INSERT OR IGNORE INTO legal_chunks (id, kind, ref_id, position, text) VALUES (?,?,?,?,?)", ++chunkId, kind, refId, i, txt));

  let refs = 0;
  for (const inst of bloc.instruments) {
    inst.provisions.forEach((p, i) => {
      q(`INSERT OR IGNORE INTO constitutional_references (id, instrument_id, instrument, instrument_short, article, label, section, text, position, url, version_note, retrieved_at, checksum)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, p.id, inst.id, inst.name, inst.short, p.article, p.label, p.section, p.text, i, inst.url, inst.version_note, inst.retrieved_at, inst.checksum);
      chunk("constitution", p.id, [`${p.label}\n${p.text}`]);
      refs++;
    });
  }
  for (const x of dec.decisions) {
    q(`INSERT OR IGNORE INTO court_decisions (id, number, title, decision_date, decision_type, law_title, outcome, topics, full_text, url, retrieved_at, checksum)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, x.id, x.id, x.title, x.date, x.decision_type, x.law_title, x.outcome, JSON.stringify(x.topics), x.text, x.url, x.retrieved_at, x.checksum);
    chunk("decision", x.id, chunkParagraphs(x.text));
  }

  // Bills (+ the clearly labelled demo amendment), with explicit ids.
  let dossierId = 0, docId = 0, versionId = 0, provId = 0;
  const t0 = now();
  const addVersion = (b: AnText, doc: number, vnum: number, label: string, isDemo: boolean) => {
    versionId++;
    q(`INSERT OR IGNORE INTO document_versions (id, document_id, version_number, label, effective_date, checksum, source_url, raw_text, is_demo, collected_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      versionId, doc, vnum, label, b.date_depot ?? null, b.checksum, isDemo ? null : b.raw_url ?? b.page_url ?? null, b.full_text, isDemo ? 1 : 0, t0);
    for (const a of b.articles) q("INSERT OR IGNORE INTO legal_provisions (id, version_id, article_number, label, heading, text, position) VALUES (?,?,?,?,?,?,?)",
      ++provId, versionId, a.number, a.label, a.heading ?? null, a.text, a.position);
  };
  for (const b of bills.bills) {
    dossierId++; docId++;
    q(`INSERT OR IGNORE INTO legislative_dossiers (id, dossier_ref, title, short_title, legislature, status, source_url, created_at) VALUES (?,?,?,?,?,?,?,?)`,
      dossierId, b.dossier_ref || `LOCAL-${b.uid}`, b.title, b.short_title ?? null, b.legislature ?? null, "under_discussion", b.page_url ?? null, t0);
    q(`INSERT OR IGNORE INTO legal_documents (id, dossier_id, uid, source_id, document_type, title, number, publication_date, url, memorandum, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      docId, dossierId, b.uid, "an-opendata", b.document_type, b.title, b.number ?? null, b.date_depot ?? null, b.page_url ?? null, b.memorandum ?? null, t0);
    addVersion(b, docId, 1, b.stage || "Version 1", false);
    if (b.uid === "PIONANR5L17B3461") addVersion(demoAmendment(b), docId, 2, "Illustrative amended text (demo – not an official version)", true);
  }

  const job = (source: string, at: string, items: number, message: string) =>
    q("INSERT INTO ingestion_jobs (source_id, started_at, finished_at, status, items, message) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM ingestion_jobs WHERE source_id = ? AND started_at = ?)",
      source, at, at, "succeeded", items, message, source, at);
  job("cc-bloc", bloc.generated_at, refs, `${bloc.instruments.length} instruments`);
  job("cc-decisions", dec.generated_at, dec.decisions.length, "Landmark decisions");
  job("an-opendata", bills.generated_at, bills.bills.length, "Instantané initial des textes récemment déposés");
  const details = JSON.stringify({ at: t0 });
  q("INSERT OR IGNORE INTO audit_logs (id, at, actor_id, action, entity, entity_id, details, prev_hash, hash) VALUES (1,?,?,?,?,?,?,?,?)",
    t0, null, "system.seeded", null, null, details, null, sha256(["", t0, "", "system.seeded", "", "", details].join("|")));
  q("INSERT OR IGNORE INTO app_meta (key, value) VALUES ('seeded', ?)", t0);

  // Send in slices to keep each request small; the marker comes last, so an interrupted seed simply re-runs.
  for (let i = 0; i < S.length; i += 400) await d.batch(S.slice(i, i + 400));
}

/** A clearly-labelled fictitious amendment, used only to demonstrate version comparison. */
function demoAmendment(b: AnText): AnText {
  const articles = b.articles.map((a) => ({
    ...a,
    text: a.text
      .replace(/vingt.quatre heures/, "quarante‑huit heures")
      .replace(/ La durée totale cumulée[^.]*\./, "")
      .concat("\n« La décision d’interruption peut faire l’objet d’un recours devant le juge administratif, qui statue dans un délai de quarante‑huit heures. »"),
  }));
  const full = articles.map((a) => `${a.label}\n${a.text}`).join("\n");
  return { ...b, articles, full_text: full, checksum: sha256(full), stage: null };
}
