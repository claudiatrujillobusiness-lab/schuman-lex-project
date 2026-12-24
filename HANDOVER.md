# Schuman Lex: handover

Status as of 3 December 2026. This document lists what works, what is unfinished, what is
known to be wrong, which external services and accounts the project depends on, and what
needs a decision. It contains no secret values: names only. Stack and code layout are in
[ARCHITECTURE.md](ARCHITECTURE.md); run and deploy steps are in [README.md](README.md).

## 1. What the application does

Schuman Lex screens French bills (projets and propositions de loi) against the French
constitutional framework, and compares them with EU law at three stages. Output is a research
note for a legal adviser, not a legal opinion.

**Working features**

- **Bills and dossiers.** Assemblée nationale bills are searchable and importable by UID or URL,
  with dossier steps from Tricoteuses. Senate texts can be imported on request, by senat.fr URL or UID.
- **Constitutional texts.** The Constitution (as revised 8 March 2024), DDHC 1789, Préambule 1946
  and the Charte de l'environnement, from conseil-constitutionnel.fr.
- **Conseil constitutionnel decisions.** A curated set of 16 landmark decisions with full text, outcome and topics.
- **Triage and analysis.** A free keyword triage flags provisions; an analysis retrieves
  constitutional passages, builds a source pack, reasons (Claude, or a rule-based fallback
  without a key), verifies every quotation and reference, and stores the result.
- **Verdicts.** Each provision gets green, yellow or red, as defined by the project owner on 23 November 2026.
- **Review.** A legal-adviser role approves, requests changes or rejects. The AI never sets an approved status.
- **Version comparison.** Word-level diff between immutable text versions.
- **Reports.** Printable research notes (print to PDF from the browser) and CSV export.
- **EU comparison.** EU excerpts from EUR-Lex and the European Parliament, with procedure links.
  Quotations are checked word for word (`scripts/verify-eu.mjs`).
- **Public demo.** A read-only site built from an approved-analyses snapshot, with no accounts and no AI key.
- **Interface in French.** Labels, categories and verification notes are translated (see section 4 for what remains).

**Scope limits built in**

- Bill analysis covers texts discussed or amended between 1 September 2025 and 30 November 2026
  (`src/lib/scope-dates.ts`). Outside this scope, nothing is triaged, screened or refreshed.
- EU procedures cover legislation approved, passed or under discussion from 1 August 2024 to 30 November 2026.
- Senate data is fetched only on request.

## 2. Partly built or not built

| Item | Status | Detail |
|---|---|---|
| Légifrance connector | Not built | Planned through PISTE. No code. The PISTE account exists, but the application subscription was not verified. Légifrance data in the Tricoteuses MCP ends 31 July 2026, so later decisions would be missing even after the connector exists. |
| Full Conseil constitutionnel dataset | Not built | Decisions are a curated list of 16. The production plan was the full CONSTIT dataset (data.gouv.fr). |
| Conseil lookups through the Tricoteuses MCP | Not switched | Agreed for Claude Code work only. The app still scrapes conseil-constitutionnel.fr and does not call the MCP (it needs a per-person OAuth sign-in). |
| Senate bulk ingest | Paused | `scripts/ingest-senat.mjs` is paused by decision. Senate texts come on request. |
| Constitutionality Monitor page | Not routed | `src/lib/monitor.ts` and `src/components/monitor-list.tsx` are from an earlier page. Nothing imports `monitor-list.tsx`, and no route serves it. Delete or rebuild. |
| EU cross-checks | Keyword-based | Matching is by keyword, and the EU links are manual. The page says so. |
| Multi-jurisdiction support | Designed, not built | The data model has a jurisdiction field. Only France is built. |
| Institutional login | Not built | The workspace uses one shared secret link, with no individual accounts or per-person audit beyond the typed reviewer name. The README says SSO (OIDC and MFA) is needed before any non-public material goes in. |

## 3. Known bugs and risks

1. **Launch configuration points to a missing route.** `.claude/launch.json` opens
   `http://localhost:3000/monitor`, which does not exist. Use `http://localhost:3000/` instead.
2. **Error text names the wrong variables.** `src/lib/db.ts` (line 112) tells you to set
   `SCHUMAN_TURSO_URL` and `SCHUMAN_TURSO_TOKEN` on Vercel. The code also accepts `TURSO_DATABASE_URL`
   and `TURSO_AUTH_TOKEN`, so the setup works either way. The message should be reworded.
3. **Launchd job still loaded.** `~/Library/LaunchAgents/com.schumanlex.rerun-french.plist` runs
   `scripts/run-rerun-french.sh` every day at 09:00 on the developer's Mac. Its work (French re-runs) is
   done, so it should be removed. It is machine-specific: the script hard-codes the local folder path.
   Removal needs the owner's confirmation.
4. **Analysis of the public demo may lag the workspace.** Commits 7f3ddd8 and 5a249a3 (typography)
   were pushed, but whether the live `schuman-lex-demo` deployment shows them was not checked.
5. **Turso token exposure.** An authentication token for the online database was pasted into a chat
   twice during the December work. Rotation was advised; completion is not confirmed. Rotate it in
   Turso and update `TURSO_AUTH_TOKEN` (or `SCHUMAN_TURSO_TOKEN`) in Vercel and in any local `.env.local`.
6. **Workspace link gives full edit rights.** Anyone with the `ACCESS_KEY` link can import,
   analyse and approve. Changing `ACCESS_KEY` in Vercel and redeploying invalidates old links and cookies.
7. **Cost control depends on one variable.** `DAILY_AI_LIMIT` (default 30) is per UTC day, shared by
   everyone. Setting it too high, or leaving `ANTHROPIC_API_KEY` set on the public demo project, costs money.
8. **Hard-coded paths.** `scripts/run-rerun-french.sh` and the launchd plist contain the local path
   `/Users/claudiatrujillo/...`. Any script that refers to a local backup or scratch folder must be changed before running elsewhere.
9. **Dead or stale files.** `src/components/monitor-list.tsx`, `src/lib/monitor.ts`, `data/monitor/`
   (see section 2). `docs/translation-tracker.md` is dated 1 December 2026 and is out of date (see section 4).
10. **Tests are thin.** The only automated test is `npm run test:grounding`. There is no test for the
    UI, the connectors or the database migrations.
11. **Scrapers depend on page layouts.** `scripts/ingest-corpus.mjs`, `ingest-decisions.mjs` and the
    connectors parse HTML from conseil-constitutionnel.fr, senat.fr and assemblee-nationale.fr. A layout change breaks them silently until re-run.
12. **Decision list is hand-maintained.** The 16 decisions in `scripts/ingest-decisions.mjs` (a SEED array)
    are curated. New decisions need manual addition.
13. **Next.js version rule.** `AGENTS.md` says the Next.js in this project has breaking changes from
    older versions. Read `node_modules/next/dist/docs/` before changing code that touches routing, caching or server actions.

## 4. Translation status

- Interface: all `t()` strings have French entries. Still English: the workspace login screen
  (`src/proxy.ts`), one label in `src/components/eu-check-panel.tsx`, and six retrieval-trace labels
  in `src/lib/retrieval.ts`. Some of these are shown to users.
- Analysis text: the 1 December tracker counted about 555,000 characters of English analysis text.
  The later French re-runs covered the demo analyses and the public snapshot (43 French analyses).
  Check the workspace database for any remaining English analyses before relying on this.
- Left in English on purpose: EU procedure data from the European Parliament API, concept labels
  used as AI input, and official French texts (in French by source). The DSA and Commission FAQ
  quotations are in English by design; the categories of those documents are translated.

## 5. External services and accounts

| Service | Used for | Needed to run? | Where the credential lives |
|---|---|---|---|
| **Anthropic API** | AI reasoning and screening | Optional (rule-based fallback without it) | `ANTHROPIC_API_KEY` in Vercel workspace settings and `.env.local` |
| **Vercel** | Hosting: `schuman-lex` (workspace) and `schuman-lex-demo` (public) | For deployment | Vercel dashboard. Hobby plan is for non-commercial use only; Pro is needed for paid work |
| **Turso** | Online database for the workspace (EU region) | Only for the online workspace | `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` in Vercel and `.env.local` |
| **GitHub** | Source repository, private (`claudiatrujillobusiness-lab/schuman-lex`) | For deployment | GitHub account |
| Assemblée nationale open data | Bill metadata and text | For imports | No key |
| Tricoteuses Parlement API | Dossiers, steps, Senate records | For imports | No key (Etalab 2.0) |
| senat.fr | Senate text pages, on request | For Senate imports | No key |
| conseil-constitutionnel.fr | Constitutional texts and decisions | For `ingest:corpus` and `ingest:decisions` | No key |
| EUR-Lex / Publications Office Cellar | EU texts | For EU ingest | No key |
| European Parliament Open Data API v2 | EU procedures | For EU ingest | No key |
| Google Fonts (via `next/font`) | Inter and Source Serif 4, fetched at build time | For build | No key |
| PISTE (Légifrance) | Not used by the app yet | No | Developer account only; no credentials in the repo |
| Tricoteuses MCP (`mcp.code4code.eu`) | Development use in Claude Code only | No | Per-person OAuth in the developer's Claude Code, not in the app |

Developer tools: Node.js 22.13 or later; Claude Code CLI (installed globally with npm).

## 6. Vercel setup

Two projects, both linked to the same private repository. Project names are `schuman-lex`
(workspace) and `schuman-lex-demo` (public demo). `vercel.json` sets the region to `cdg1` (Paris).

**`schuman-lex` (workspace)** environment variable names:
- `ACCESS_KEY`: secret link key. Generate with `openssl rand -base64 32`.
- `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`: or the `SCHUMAN_TURSO_URL` and `SCHUMAN_TURSO_TOKEN` pair.
- `ANTHROPIC_API_KEY`: optional.
- `DAILY_AI_LIMIT`: optional, default 30.
- Optional tuning: `LEX_MODEL`, `LEX_EFFORT`, `LEX_BRIEF`, `AI_SCREEN_SCOPE`, `AI_SCREEN_BATCH`.

Open the link once as `https://<project>.vercel.app/?key=<ACCESS_KEY>`. The first visit builds the
database and loads the corpus and bills. Then share the link.

**`schuman-lex-demo` (public)** environment variable names:
- `SCHUMAN_PUBLIC_DEMO=1` only. Do not add `ANTHROPIC_API_KEY`, `ACCESS_KEY` or Turso variables.
- Build and run use the committed snapshot `data/public/schuman-lex-public.db`.

Check on each deployment that the demo shows no import, analysis or review controls.

## 7. Data and files

- **Committed:** sources, `data/corpus`, `data/seed`, `data/tricoteuses/steps.json`, `data/eu`,
  `data/demo`, `data/monitor`, and the public snapshot `data/public/schuman-lex-public.db`.
- **Not committed (git-ignored):** `.env*` except `.env.example`, `node_modules`, `.next`, `.vercel`,
  `*.tsbuildinfo`, `next-env.d.ts`, and all `data/*.db` files. The working database
  (`data/schuman-lex.db`) and the Turso export (`data/online-export.db`) hold analyses and must not be shared
  outside the project without checking the access rules.
- **Outside the repo:** backups in `/Users/claudiatrujillo/Backups/schuman-lex/2026-12-03/` on the developer's Mac.
  A candidate copy of the online database is in a session scratch folder and should be deleted.
- **Public snapshot:** check it before any commit. It contains approved analyses and official texts only.

## 8. Decisions needed from the owner

1. Remove the launchd job `com.schumanlex.rerun-french`? (Recommended: yes.)
2. Delete the scratch copy of the online database and the local export once the handover is accepted?
3. Confirm the Turso token has been rotated.
4. Decide whether the Légifrance connector is needed, and whether the PISTE subscription should be requested.
5. Decide who should hold the workspace link, and whether institutional login is required before real client material goes in.
6. Decide the hosting plan. The Vercel Hobby plan is non-commercial only.
7. Confirm the live `schuman-lex-demo` shows the latest French text and typography.

## 9. Migration notes

- The AI step is isolated. Replacing Claude with another model means changing `src/lib/analysis/claude.ts`
  (request and prompt), keeping the output contract in `schema.ts`, and re-running `test:grounding`.
  Verification (`verify.ts`) does not depend on the model and should not change.
- The database is plain SQLite, with a Turso option. Nothing depends on Claude Code, the Tricoteuses
  MCP or the developer's Mac, except the launchd job and the hard-coded paths in section 3.
- Keep the English-to-French tables in `src/lib/fr.ts` when changing interface strings.
- Keep the repository private. Check that `.env.local` is absent from any archive before sharing it.
