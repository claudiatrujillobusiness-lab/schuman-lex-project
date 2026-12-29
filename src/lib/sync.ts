import "server-only";
import { audit, db, logIngestion, storeText, type AnText, type Arg } from "./db";
import { fetchBillText } from "./connectors/bills.mjs";
import { fetchAnText } from "./connectors/an.mjs";
import { BILL_TYPE_CODES, getJson } from "./connectors/tricoteuses.mjs";
import { screenVersion } from "./analysis/screen";
import { mistralConfigured } from "./analysis/mistral";
import { runEuAnalysis } from "./analysis/eu";
import { documentInScope } from "./scope";

// Scheduled sync of the legislative corpus: refresh the texts already followed,
// discover the bills newly deposited at the Assemblée nationale, and resume the
// automatic constitutional screen where it stopped (daily AI limit, batch size).
// Reuses the same connectors and the same screen pipeline as a manual import, so
// the AI daily budget applies to the sync exactly as to a human click.
//
// STRICTLY ADDITIVE GUARANTEE: the sync never deletes or rewrites anything.
// Existing dossiers, documents, versions and analyses are kept untouched —
// storeText reuses them by dossier_ref/uid, skips texts whose checksum is
// unchanged, and only adds a new immutable version when a text actually changed.

const num = (v: string | undefined, fallback: number) => (Number(v ?? fallback) || fallback);

export const SYNC_ENABLED = (process.env.SYNC_ENABLED ?? "1") !== "0";
export const SYNC_MAX_IMPORTS = Math.max(1, num(process.env.SYNC_MAX_IMPORTS, 10));
export const SYNC_DISCOVER = Math.max(1, num(process.env.SYNC_DISCOVER, 100));
export const SYNC_LOOKBACK_DAYS = Math.max(1, num(process.env.SYNC_LOOKBACK_DAYS, 30));
export const SYNC_SCREEN_VERSIONS = Math.max(0, num(process.env.SYNC_SCREEN_VERSIONS, 3));
export const SYNC_EU_DOSSIERS = Math.max(0, num(process.env.SYNC_EU_DOSSIERS, 2));
export const SYNC_REFRESH_LIMIT = 20;

export type SyncResult = {
  stopped: "ok" | "disabled" | "already_running";
  refreshed: number;
  refreshedNewVersions: number;
  discovered: number;
  imported: number;
  backfilled: number;
  screensRun: number;
  analysed: number;
  euAnalysed: number;
  errors: string[];
};

export type SyncOptions = {
  // One-off catch-up: import specific official text URLs (AN/Sénat), outside the
  // rolling look-back window. Bounded to 10 URLs per call; idempotent by checksum.
  backfillUrls?: string[];
  // Temporary discovery look-back override (days, 1-365) for a wider catch-up run.
  lookbackDays?: number;
};

let running = false;

type DiscoveredDoc = { uid: string; dateDepot?: string | null };

async function discoverNewDocuments(): Promise<DiscoveredDoc[]> {
  const params = {
    chambre: ["AN"],
    typeCode: BILL_TYPE_CODES,
    perPage: SYNC_DISCOVER,
    select: ["uid", "dateDepot", "denominationStructurelle", "numNotice", "provenance"],
  };
  try {
    const body = (await getJson("/documents/json", { ...params, sort: "-dateDepot" })) as { data?: DiscoveredDoc[] };
    return body.data ?? [];
  } catch {
    // The API may not support the sort parameter; the listing without it is still usable.
    const body = (await getJson("/documents/json", params)) as { data?: DiscoveredDoc[] };
    return body.data ?? [];
  }
}

export async function runSync(actorId: string, opts: SyncOptions = {}): Promise<SyncResult> {
  const result: SyncResult = {
    stopped: "ok", refreshed: 0, refreshedNewVersions: 0, discovered: 0,
    imported: 0, backfilled: 0, screensRun: 0, analysed: 0, euAnalysed: 0, errors: [],
  };

  /** EU frame analysis for a freshly stored version (skipped for the PLF 2027 and reruns). */
  const euAfterStore = async (stored: { dossierId: number; created: boolean }) => {
    if (!stored.created) return;
    try {
      const eu = await runEuAnalysis(stored.dossierId, actorId);
      result.euAnalysed += eu.added;
      result.errors.push(...eu.errors);
    } catch (e) {
      result.errors.push(`eu_analysis ${stored.dossierId}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  if (!SYNC_ENABLED) {
    result.stopped = "disabled";
    return result;
  }
  if (running) {
    result.stopped = "already_running";
    return result;
  }
  running = true;
  const conn = await db();
  try {
    // Phase 0: targeted backfill of specific official texts (URLs), e.g. laws older
    // than the discovery look-back window. Same pipeline as a manual import; the
    // AI daily budget applies exactly as to a human click.
    const backfill = (opts.backfillUrls ?? []).map((u) => u.trim()).filter(Boolean).slice(0, 10);
    for (const url of backfill) {
      try {
        const fetched = (await fetchBillText(url)) as { text: AnText; sourceId: string };
        const stored = await storeText(fetched.text, {
          sourceId: fetched.sourceId || "an-opendata",
          actorId,
        });
        if (stored.created) {
          result.backfilled++;
          result.screensRun++;
          const screen = await screenVersion(stored.versionId, actorId);
          result.analysed += screen.analysedNow;
          if (screen.stopped === "daily_limit" || screen.stopped === "no_ai_engine") break;
          await euAfterStore(stored);
        }
      } catch (e) {
        result.errors.push(`backfill ${url}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    // Phase 1: re-fetch the followed texts; an unchanged checksum stores nothing,
    // a changed text stores a new immutable version and is screened again.
    const followed = await conn.all<{ id: number; uid: string; source_id: string | null }>(
      `SELECT id, uid, source_id FROM legal_documents
       WHERE uid IS NOT NULL AND source_id IN ('an-opendata', 'senat')
       ORDER BY created_at DESC LIMIT ?`, SYNC_REFRESH_LIMIT);
    for (const doc of followed) {
      try {
        const fetched = (await fetchBillText(doc.uid)) as { text: AnText; sourceId: string };
        const stored = await storeText(fetched.text, {
          sourceId: fetched.sourceId || doc.source_id || "an-opendata",
          versionLabel: `${fetched.text.stage ?? "Texte officiel"} (mis à jour)`,
          actorId,
        });
        result.refreshed++;
        if (stored.created) {
          result.refreshedNewVersions++;
          result.screensRun++;
          const screen = await screenVersion(stored.versionId, actorId);
          result.analysed += screen.analysedNow;
          if (screen.stopped === "daily_limit" || screen.stopped === "no_ai_engine") break;
        }
      } catch (e) {
        result.errors.push(`refresh ${doc.uid}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    // Phase 2: bills newly deposited at the Assemblée nationale (projets et
    // propositions de loi), within the look-back window, not yet in the corpus.
    try {
      const docs = await discoverNewDocuments();
      const lookback = Math.min(365, Math.max(1, opts.lookbackDays ?? SYNC_LOOKBACK_DAYS));
      const cutoff = new Date(Date.now() - lookback * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const recent = docs.filter((d) => d.uid && d.dateDepot && d.dateDepot.slice(0, 10) >= cutoff);
      result.discovered = recent.length;
      const known = await conn.all<{ uid: string }>(
        `SELECT uid FROM legal_documents WHERE uid IN (${recent.map(() => "?").join(",") || "NULL"})`,
        ...(recent.map((d) => d.uid) as Arg[]));
      const knownUids = new Set(known.map((k) => k.uid));
      for (const doc of recent) {
        if (result.imported >= SYNC_MAX_IMPORTS) break;
        if (knownUids.has(doc.uid)) continue;
        try {
          const text = (await fetchAnText(doc.uid)) as unknown as AnText;
          const stored = await storeText(text, { sourceId: "an-opendata", actorId });
          if (stored.created) {
            result.imported++;
            result.screensRun++;
            const screen = await screenVersion(stored.versionId, actorId);
            result.analysed += screen.analysedNow;
            if (screen.stopped === "daily_limit" || screen.stopped === "no_ai_engine") break;
            await euAfterStore(stored);
          }
        } catch (e) {
          result.errors.push(`import ${doc.uid}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    } catch (e) {
      result.errors.push(`discover: ${e instanceof Error ? e.message : String(e)}`);
    }

    // Phase 3: resume the automatic screen for the latest versions that still have
    // unscreened articles; screenVersion skips what is already analysed and stops
    // on the daily AI limit, so repeated runs converge without overspending.
    if (SYNC_SCREEN_VERSIONS > 0) {
      const candidates = await conn.all<{ id: number }>(
        `SELECT v.id FROM document_versions v
         JOIN legal_documents d ON d.id = v.document_id
         WHERE v.is_demo = 0 AND d.uid IS NOT NULL
           AND EXISTS (
             SELECT 1 FROM legal_provisions p
             WHERE p.version_id = v.id
               AND NOT EXISTS (SELECT 1 FROM legal_analyses a WHERE a.provision_id = p.id)
           )
         ORDER BY v.collected_at DESC LIMIT 12`);
      for (const candidate of candidates) {
        if (result.screensRun >= SYNC_SCREEN_VERSIONS) break;
        if (!(await documentInScope(candidate.id))) continue;
        try {
          const screen = await screenVersion(candidate.id, actorId);
          if (screen.stopped === "out_of_scope") continue;
          result.screensRun++;
          result.analysed += screen.analysedNow;
          if (screen.stopped === "daily_limit" || screen.stopped === "no_ai_engine") break;
        } catch (e) {
          result.errors.push(`screen ${candidate.id}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }
    // Phase 4: EU frame analysis (EUR-Lex) catch-up — dossiers that have a stored
    // version but no EU analysis yet, oldest first, PLF 2027 excluded inside
    // runEuAnalysis. One AI call per dossier; the quota caps the spend.
    if (SYNC_EU_DOSSIERS > 0 && mistralConfigured()) {
      const euCandidates = await conn.all<{ id: number }>(
        `SELECT d.id FROM legislative_dossiers d
         JOIN legal_documents doc ON doc.dossier_id = d.id
         JOIN document_versions v ON v.document_id = doc.id AND v.is_demo = 0
         WHERE doc.uid IS NOT NULL
         GROUP BY d.id
         HAVING (SELECT COUNT(*) FROM eu_analyses e
                 WHERE e.dossier_id = d.id
                   AND e.version_id = (SELECT MAX(v2.id) FROM document_versions v2 JOIN legal_documents d2 ON d2.id = v2.document_id WHERE d2.dossier_id = d.id)) = 0
         ORDER BY d.id LIMIT ?`, SYNC_EU_DOSSIERS);
      for (const c of euCandidates) {
        try {
          const eu = await runEuAnalysis(c.id, actorId);
          result.euAnalysed += eu.added;
          result.errors.push(...eu.errors);
          if (eu.skipped === "daily_limit") break;
        } catch (e) {
          result.errors.push(`eu_analysis ${c.id}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }

  } finally {
    running = false;
  }

  const summary = `sync: imported=${result.imported} refreshed=${result.refreshedNewVersions} screens=${result.screensRun} analysed=${result.analysed} errors=${result.errors.length}`;
  const status = result.errors.length > 0 && result.imported === 0 && result.refreshedNewVersions === 0 && result.screensRun === 0 ? "failed" : "succeeded";
  await logIngestion("an-opendata", status, result.imported, summary);
  await audit(conn, actorId, "sync.run", "sources", null, { ...result, status, summary });
  return result;
}
