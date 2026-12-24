#!/usr/bin/env node
// Copies the ONLINE database (Turso) into a local SQLite file, so the public
// snapshot can be built from it. Read-only on the online side: it only SELECTs.
//
// Credentials are read from environment variables in YOUR terminal, never from
// files or chat:
//   TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... node scripts/export-online.mjs
//
// Output: data/online-export.db (git-ignored by the /data/*.db rule).
import { createClient } from "@libsql/client";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Work from the project folder, wherever the script is started from.
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url || !authToken) {
  console.error("Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in this Terminal session first.");
  process.exit(1);
}

const out = path.join(projectRoot, "data", "online-export.db");
fs.mkdirSync(path.dirname(out), { recursive: true });
for (const f of [out, `${out}-wal`, `${out}-shm`]) fs.rmSync(f, { force: true });

const remote = createClient({ url, authToken });
const local = new DatabaseSync(out);
local.exec("PRAGMA foreign_keys = OFF;");

// 1. Recreate tables, indexes and triggers exactly as they are online.
const objects = (await remote.execute("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END, name")).rows;
const tables = objects.filter((o) => o.type === "table").map((o) => o.name);
for (const o of objects) local.exec(String(o.sql));

// 2. Copy every row.
let total = 0;
for (const t of tables) {
  const rs = await remote.execute(`SELECT * FROM "${t.replace(/"/g, '""')}"`);
  if (rs.rows.length === 0) { console.log(`${t}: 0`); continue; }
  const cols = rs.columns.map((c) => `"${c.replace(/"/g, '""')}"`).join(",");
  const marks = rs.columns.map(() => "?").join(",");
  const ins = local.prepare(`INSERT INTO "${t.replace(/"/g, '""')}" (${cols}) VALUES (${marks})`);
  local.exec("BEGIN");
  for (const row of rs.rows) ins.run(...rs.columns.map((c) => {
    const v = row[c];
    return v === undefined ? null : typeof v === "bigint" ? Number(v) : v;
  }));
  local.exec("COMMIT");
  total += rs.rows.length;
  console.log(`${t}: ${rs.rows.length}`);
}
local.close();
console.log(`\nExported ${total} rows to ${path.relative(projectRoot, out)}`);
console.log("Next: node scripts/make-public-snapshot.mjs --from data/online-export.db  (run from the project folder)");
