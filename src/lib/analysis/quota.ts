import "server-only";
import { db } from "../db";

// Spend limit for paid AI analyses: at most DAILY_AI_LIMIT per UTC day across
// everyone who has the link (default 30). The slot is taken before the call
// and kept even if the call fails, so retries cannot bypass the limit.

export const DAILY_LIMIT = Math.max(0, Number(process.env.DAILY_AI_LIMIT ?? 100) || 0);

export async function reserveAiSlot(): Promise<{ ok: true; used: number; limit: number } | { ok: false; used: number; limit: number }> {
  const day = new Date().toISOString().slice(0, 10);
  const conn = await db();
  return conn.tx(async (t) => {
    const row = await t.get<{ count: number }>("SELECT count FROM ai_usage WHERE day = ?", day);
    const used = row?.count ?? 0;
    if (used >= DAILY_LIMIT) return { ok: false as const, used, limit: DAILY_LIMIT };
    if (row) await t.run("UPDATE ai_usage SET count = count + 1 WHERE day = ?", day);
    else await t.run("INSERT INTO ai_usage (day, count) VALUES (?, 1)", day);
    return { ok: true as const, used: used + 1, limit: DAILY_LIMIT };
  });
}

export async function aiUsageToday(): Promise<{ used: number; limit: number }> {
  const day = new Date().toISOString().slice(0, 10);
  const row = await (await db()).get<{ count: number }>("SELECT count FROM ai_usage WHERE day = ?", day);
  return { used: row?.count ?? 0, limit: DAILY_LIMIT };
}
