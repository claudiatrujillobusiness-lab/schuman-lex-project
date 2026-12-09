# Schuman Lex: architecture

This document describes how the code is organised, how data flows through it, and where to
change things. For run and deploy steps see [README.md](README.md). For status, gaps and
accounts see [HANDOVER.md](HANDOVER.md).

## 1. Stack

| Layer | Technology | Where |
|---|---|---|
| Framework | Next.js 16.4.6, App Router, React 19.3, TypeScript | `src/app`, `next.config.ts` |
| Styling | Tailwind CSS 4.3.3 (`@theme` tokens), custom classes | `src/app/globals.css`, `src/components/ui.tsx` |
| Fonts | Inter (interface and body), Source Serif 4 (headings, quotations) via `next/font/google` | `src/app/layout.tsx` |
| Database (local) | `node:sqlite` on `data/schuman-lex.db` (git-ignored) | `src/lib/db.ts` |
| Database (online) | Turso (hosted SQLite) through `@libsql/client` | `src/lib/db.ts` |
| AI | Anthropic SDK (`@anthropic-ai/sdk`), default model `claude-opus-5-5` | `src/lib/analysis/claude.ts` |
| Validation | Zod 4 (AI output schema) | `src/lib/analysis/schema.ts` |
| Hosting | Vercel (two projects), region `cdg1` | `vercel.json` |

Node.js 22.13 or later is required: the code uses the built-in `node:sqlite` module.

## 2. Folder layout

```
src/
  app/                    Routes (App Router). Server components by default; actions in actions.ts
    page.tsx              Home: dossiers, status overview
    search/               Search bills and texts; import by URL or UID
    dossiers/             Bill dossiers; dossiers/[id] lists the provisions of a text
    provisions/[id]/      One provision: text, analysis, findings, evidence, review
    compare/              Version comparison (word-level diff)
    eu-check/             EU comparison and procedure links for a text
    jurisprudence/        Conseil constitutionnel decisions (curated list)
    constitution/         Constitutional texts (bloc de constitutionnalité)
    reports/, reports/[id]/   Printable research notes
    api/reports/[id]/csv/ CSV export of a report (route handler)
    review/               Legal-adviser review queue
    admin/                Audit log and model-run log
    demo/                 Static worked example (loi n° 2026-813), data in data/demo/
    actions.ts            Server actions for imports, analyses, reviews, approvals
  proxy.ts                Access gate for the online workspace (ACCESS_KEY)
  components/             UI pieces: ui.tsx (cards, headers, badges), nav, forms, print button,
                          decisions-view, eu-check-panel, eu-procedure-panel, search-results, tour
                          monitor-list.tsx is not used anywhere (see HANDOVER.md)
  lib/
    db.ts                 Chooses the database and runs the seed on first start
    schema.ts             The SQL schema as a string, and the immutability triggers
    queries.ts            Read queries used by pages
    text.ts, text-search.ts, search.ts   Text normalisation and FTS5 search
    diff.ts               Word-level version comparison
    report.ts             Report assembly for pages and CSV
    access.ts             ACCESS_KEY checks, cookie token, public-demo switch
    mode.ts               Public demo flag (SCHUMAN_PUBLIC_DEMO)
    scope.ts, scope-dates.ts   Analysis scope dates (bills 1 Sep 2025 to 30 Nov 2026; EU 1 Aug 2024 to 30 Nov 2026)
    session.ts            Session and reviewer identity for the workspace (no accounts)
    lang.ts, lang-server.ts, fr.ts   Interface language. fr.ts maps English keys to French
    concepts.ts           Legal-concept taxonomy used by retrieval
    retrieval.ts          Retrieves constitutional articles and decision passages for a provision
    tricoteuses-search.ts Bill search over the Tricoteuses data
    monitor.ts            Earlier "Constitutionality Monitor" data helper (no route; see HANDOVER.md)
    analysis/
      triage.ts           Free keyword score per provision (flag threshold 6)
      screen.ts           Batch AI screening of in-scope provisions (AI_SCREEN_SCOPE, AI_SCREEN_BATCH)
      run.ts              Orchestrates one analysis: retrieve, reason, verify, store
      pack.ts             Source pack: the only text the AI is allowed to use
      claude.ts           Claude call and prompt (LEX_MODEL, LEX_EFFORT, LEX_BRIEF)
      schema.ts           Zod schema for the AI output
      verify.ts           Deterministic checks: quotations verbatim, references traceable
      citations.ts        Citation extraction used by verify.ts
      heuristic.ts        Rule-based fallback when no AI key is set
      quota.ts            Daily AI limit (DAILY_AI_LIMIT, UTC day)
    connectors/
      an.mjs              Assemblée nationale open data (bill metadata and text)
      senat.mjs           Sénat texts, on request only (senat.fr page)
      tricoteuses.mjs     Tricoteuses Parlement API (dossiers, steps)
      bills.mjs           Picks the connector from a UID or URL
      eurlex.mjs          EUR-Lex / Publications Office Cellar (EU texts)
      ep.mjs              European Parliament Open Data API v2 (EU procedures)
      html.mjs            Fetch and text extraction helpers, sha256
data/
  corpus/                 bloc.json (constitutional texts), decisions.json (16 decisions)
  seed/an-bills.json      Four bills, loaded on first start
  tricoteuses/steps.json  Parliamentary steps written by ingest-tricoteuses.mjs
  eu/                     EU comparison data: comparison.json, procedure-links.json, official/ and sources/ excerpts
  demo/                   Demo analysis JSON and its saved sources
  monitor/                bills.json and senat.json for the unused monitor helper
  public/schuman-lex-public.db   Committed read-only snapshot for the public demo
  schuman-lex.db          Local working database (git-ignored, created at run time)
scripts/                  Ingest, snapshot, verification and maintenance scripts (see section 6)
docs/translation-tracker.md   English-to-French status (dated 1 Dec 2026, partly out of date)
.claude/launch.json       Local dev-server configuration for the preview tool
```

## 3. Data flow

**Import.** A bill is imported from the Assemblée nationale (open data, `an.mjs`) or Tricoteuses
(dossier and steps, `tricoteuses.mjs`). Senate texts are fetched only when someone imports or
refreshes a specific Senate text. The text is stored as an immutable `document_versions` row
(a DB trigger blocks edits), and its articles become `legal_provisions` rows.

**Triage.** Each in-scope provision gets a free keyword score (`triage.ts`). Scores of 6 or more
are flagged. Triage results are stored in `triage_results`.

**Analysis.** For one provision (`run.ts`):
1. **Retrieve** (`retrieval.ts`): explicit citations in the text, legal concepts (`concepts.ts`),
   and French full-text search (FTS5) over the constitution and decision paragraphs. The trace is stored.
2. **Pack** (`pack.ts`): the article, the explanatory memorandum, the retrieved passages. Stored with the analysis.
3. **Reason** (`claude.ts`): Claude returns a note validated by `schema.ts`. Without an AI key,
   `heuristic.ts` produces a rule-based note that cannot weigh safeguards.
4. **Verify** (`verify.ts`, `citations.ts`): a finding is dropped if its constitutional reference
   is not in the pack, if a quotation is not verbatim in the supplied text, or if its prose cites a
   legal source that cannot be traced to the pack. `test:grounding` tests these checks with fabricated output.
5. **Store** as `legal_analyses` (status `screened`), `analysis_findings`, `analysis_evidence`, with a `model_runs` row.

**Review.** Only a reviewer with the legal-adviser role can approve, request changes or reject
(`review/`, `actions.ts`). The AI never sets a validated status. Every change writes to the
hash-chained audit log.

**Screening in bulk.** `screen.ts` runs the analysis on in-scope provisions, highest triage score
first, in batches of `AI_SCREEN_BATCH` (default 10) per run. `AI_SCREEN_SCOPE=flagged` limits it
to flagged provisions. Every AI call goes through `quota.ts`, so the daily limit applies.

**EU comparison.** `eu-check` and `data/eu/comparison.json` hold EU excerpts, each quotation
checked word for word by `scripts/verify-eu.mjs`. Keyword matching links procedures; it is not a legal conclusion.

**Output.** Pages render the stored rows. Reports are printable pages (print to PDF from the
browser) and CSV from `api/reports/[id]/csv`.

## 4. Database

- Schema: `src/lib/schema.ts`. Main tables: `legislative_dossiers`, `legal_documents`,
  `document_versions` (immutable), `legal_provisions`, `legal_analyses`, `analysis_findings`,
  `analysis_evidence`, `triage_results`, `eu_procedures`, `tricoteuses_records`, `model_runs`,
  `audit_log` (hash-chained), plus users, decisions and constitutional texts.
- Choice of database (`db.ts`):
  - `SCHUMAN_PUBLIC_DEMO=1`: read-only `data/public/schuman-lex-public.db` (or `LEX_DB_PATH`).
  - `SCHUMAN_TURSO_URL` or `TURSO_DATABASE_URL` set: Turso (used on Vercel).
  - Otherwise: local file `data/schuman-lex.db` (or `LEX_DB_PATH`).
  - On Vercel (`VERCEL` set) without a Turso URL, the app refuses to start rather than write to temporary disk.
- First start on an empty database loads `data/corpus`, `data/seed` and `data/tricoteuses`.
- The `users` table is seeded with `u-workspace` (and demo users locally). The online copy holds only `u-workspace`; the demo users exist only locally (see HANDOVER.md).

## 5. Access control and modes

- **Workspace (default when `ACCESS_KEY` is set):** `src/proxy.ts` requires `?key=` once, then sets a
  30-day cookie holding a hash of the key. Each data-changing action checks the cookie again.
  Comparison is constant-time.
- **Public demo (`SCHUMAN_PUBLIC_DEMO=1`):** the access gate is off, every visitor is read-only,
  import, analysis and review are disabled, and the snapshot is the only data source.
- **Local (neither set):** no gate, full functionality, local database.

Legal-adviser approval is recorded by the reviewer's typed name. There is no individual login.

## 6. Scripts

| Script | Purpose | Network |
|---|---|---|
| `npm run ingest:corpus` | Refresh constitutional texts from conseil-constitutionnel.fr | yes |
| `npm run ingest:decisions` | Add decisions by path (for example `2023/2023850DC`) | yes |
| `npm run ingest:an` | Refresh bills by UID or URL into `data/seed/an-bills.json` | yes |
| `scripts/ingest-tricoteuses.mjs` | Write `data/tricoteuses/steps.json` | yes |
| `scripts/ingest-senat.mjs` | Senate track of transmitted bills. Paused: on request only | yes |
| `scripts/ingest-eurlex.mjs` | EU texts | yes |
| `scripts/make-public-snapshot.mjs` | Build the public demo snapshot (`npm run demo:snapshot`) | no |
| `scripts/export-online.mjs` | Read-only copy of the Turso database to `data/online-export.db` | yes (needs `TURSO_*` vars) |
| `scripts/verify-demo.mjs`, `scripts/verify-eu.mjs` | Quotation checks | no |
| `scripts/test-grounding.ts` | Automated verifier test (`npm run test:grounding`) | no |
| `scripts/rerun-french.mts`, `scripts/run-rerun-french.sh` | One-off re-run of English analyses in French, respecting the daily limit. Used by a launchd job (see HANDOVER.md) | yes |

The Turso sync scripts used in December 2026 lived outside the repository and are not part of it.

## 7. Configuration

Environment variable names and meanings: [.env.example](.env.example). Build-time and run-time
settings: `next.config.ts` (`cacheComponents`, `partialPrefetching`, tracing of `data/public/**`
into every server route, Tailwind loader for `*.css`). Region: `vercel.json`.

## 8. Known architectural limits

- SQLite (local and Turso) is used throughout. The schema maps to PostgreSQL, but no migration is written.
- All AI and network calls happen inside server code. Nothing runs in the browser.
- The public demo cannot reach the database to write; it is a read-only file served at runtime.
- The Légifrance connector is not implemented. Constitutional references come from conseil-constitutionnel.fr scraping and a curated decisions list.
