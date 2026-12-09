import { db } from "../src/lib/db";
import { runAnalysis } from "../src/lib/analysis/run";

const conn = await db();
const rows = await conn.all<{ provision_id: number }>(
  `SELECT a.provision_id FROM legal_analyses a WHERE a.language = ? AND a.id = (SELECT MAX(id) FROM legal_analyses b WHERE b.provision_id = a.provision_id) ORDER BY a.provision_id`, "en");
console.log(`English provisions to re-run: ${rows.length}`);
let done = 0;
for (const r of rows) {
  try {
    const id = await runAnalysis(r.provision_id, "u-admin", "fr", { aiOnly: true });
    if (id === null) { console.log(`STOP: daily limit reached or AI off, after ${done} re-runs`); break; }
    done++;
    console.log(`provision ${r.provision_id} -> analysis ${id} (${done}/${rows.length})`);
  } catch (e) {
    console.log(`provision ${r.provision_id} FAILED: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`);
  }
}
console.log(`done: ${done}`);
process.exit(0);
