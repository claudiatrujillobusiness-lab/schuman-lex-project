# Schuman Lex — prototype

Parliamentary constitutional intelligence for the Assemblée nationale: screen a bill
article by article against the French *bloc de constitutionnalité*, retrieve the relevant
Conseil constitutionnel decisions, and produce an evidence-linked research note that a
legal adviser validates.

## Project aim

Schuman Lex examines French bills that have been adopted or are still under discussion:

1. **Constitutional screening.** Each bill is compared with the French Constitution, the
   *bloc de constitutionnalité* and the Conseil constitutionnel's decisions. Every point
   checked is reported, including points with no conflict found. Each provision gets a
   verdict: **green** (no conflict found on the points checked), **yellow** (a possible
   conflict or an unexamined ground that needs a legal adviser's review) or **red** (a
   conflict the Conseil has already ruled on, or a clear conflict with the constitutional
   text). *Definitions confirmed by the project owner on 23 November 2026.*
2. **EU comparison.** Each bill is checked against EU law at three stages: adopted
   instruments in force, legislation under discussion in the European Parliament or the
   Council of the EU, and Commission proposals still being prepared.

The output is a research aid for a legal adviser. It is not a legal opinion. This is the "first milestone" demo of the LEXCONSTITUTION
specification (the project's working name, now Schuman Lex) (spec §14): French constitutional analysis only; EU, member-state, Canada
and Australia comparison is designed for (jurisdiction field everywhere) but not built.

> Screening aid, not a legal opinion. Only the Conseil constitutionnel rules on
> constitutionality. Every finding is a draft until a legal adviser approves it.

## Handover documents

- **README.md** (this file): what the project is, how to run, build, test and deploy it.
- **[ARCHITECTURE.md](ARCHITECTURE.md)**: stack, folder layout, data flow, database, analysis pipeline, access control.
- **[HANDOVER.md](HANDOVER.md)**: feature status, unfinished work, known bugs, external services and accounts, Vercel setup, open decisions.
- **[.env.example](.env.example)**: every environment variable name the code reads, with no values.

## Build, test and deploy (quick reference)

```bash
npm install            # Node 22.13+ (node:sqlite is built in)
npm run dev            # local app on http://localhost:3000 (data/schuman-lex.db, created on first start)
npm run typecheck      # next typegen + tsc --noEmit
npm run lint           # ESLint 9 with eslint-config-next
npm run test:grounding # checks that fabricated AI output is rejected by the verifier
npm run build          # production build of the workspace
npm run start          # serve the production build locally
npm run demo:snapshot  # rebuild data/public/schuman-lex-public.db from data/schuman-lex.db
npm run demo:build     # production build in public read-only mode (SCHUMAN_PUBLIC_DEMO=1)
npm run demo:start     # serve the public read-only build locally
```

There is no end-to-end test suite. `npm run test:grounding` is the only automated test. Two
quotation checks run by hand with `node`: `scripts/verify-demo.mjs` (quotations in the demo analysis
against its saved sources) and `scripts/verify-eu.mjs` (EU quotations against their excerpts). Both
exit with an error if a quotation does not match word for word.

**Deploy (Vercel, two projects, both from the same private GitHub repository):**

- `schuman-lex`: the online workspace. Needs `ACCESS_KEY`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`;
  optional `ANTHROPIC_API_KEY`, `DAILY_AI_LIMIT`. Without `ACCESS_KEY` the app is open to anyone.
- `schuman-lex-demo`: the public read-only site. Needs `SCHUMAN_PUBLIC_DEMO=1` only. Do not add
  `ANTHROPIC_API_KEY` or Turso variables to it. It serves the committed snapshot.

The demo project deploys automatically from `main`. Check the Git settings of `schuman-lex` in Vercel
before relying on that for the workspace. The demo content changes only when
`data/public/schuman-lex-public.db` changes. Full variable list: [.env.example](.env.example).

## Run it

Requires Node 22.13+ (uses the built-in `node:sqlite`; no database server needed).

```bash
npm install
npm run dev          # http://localhost:3000
```

On first start the app builds `data/schuman-lex.db` from the snapshots in `data/`:

| Data | Source | Snapshot |
|---|---|---|
| Constitution 1958 (as revised 8 March 2024), DDHC 1789, Préambule 1946, Charte de l'environnement | conseil-constitutionnel.fr | `data/corpus/bloc.json` |
| 16 landmark Constitutional Council decisions (full text, outcome, abstract topics) | conseil-constitutionnel.fr | `data/corpus/decisions.json` |
| 4 bills tabled on 10 Nov 2026 (n° 3454, 3456, 3461, 3463) | Assemblée nationale open data | `data/seed/an-bills.json` |
| One **fictitious** amended version of n° 3461, clearly labelled, to demo version comparison | generated | — |

Any other bill, from the Assemblée nationale or the Sénat, can be imported from the UI by
URL or UID (e.g. `PIONANR5L17B3453`, `https://www.senat.fr/leg/ppl25-945.html`,
`PIONSNR5S479B0945`), or from the live search results.

### Parliament data: Tricoteuses

Bill dossiers and texts of both chambers (projets et propositions de loi) are found through the
[Tricoteuses Parlement API](https://parlement.tricoteuses.fr/docs) (Etalab 2.0, no key needed):
`src/lib/connectors/tricoteuses.mjs`, `src/lib/tricoteuses-search.ts`. The article text comes
from the official chamber site: assemblee-nationale.fr open data (`connectors/an.mjs`) or the
senat.fr text page (`connectors/senat.mjs`), because the API has no article text for Senate bills.
`connectors/bills.mjs` picks the connector from the UID or URL.

For now Senate data is fetched **only on request**: importing a Senate text by its senat.fr URL
or UID, or checking it for a new version. Search lists Assemblée nationale bills only, and
`scripts/ingest-senat.mjs` is paused.

Moulineuse (`https://mcp.code4code.eu/mcp`, the Tricoteuses MCP server) needs an OAuth sign-in
per person, so the app does not call it; use it from Claude Code to explore the data. Calling it
from the server would need a Code4Code service account (`client_credentials`) kept in env vars.

### Automatic sync of new bills

Every day a Vercel cron calls `GET /api/sync` (see `vercel.json`, 5 h UTC), which runs
`src/lib/sync.ts`:

1. it re-fetches the followed texts (Assemblée nationale and Sénat); an unchanged checksum
   stores nothing, a changed text becomes a new immutable version;
2. it lists the bills newly deposited at the Assemblée nationale (projets et propositions,
   deposit date within the last 7 days) and imports up to 5 that are not yet in the corpus;
3. it resumes the automatic constitutional screen where it stopped, within the daily AI budget.

Every step reuses the same connectors and the same `screenVersion` pipeline as a manual import,
so the AI daily limit applies identically. Each run is logged in `ingestion_jobs` and the audit
log; the admin page shows the last runs and a **Lancer la synchronisation maintenant** button.

To activate it, set `CRON_SECRET` on Vercel (the cron sends it as a Bearer token) and optionally
tune `SYNC_ENABLED`, `SYNC_MAX_IMPORTS`, `SYNC_DISCOVER`, `SYNC_LOOKBACK_DAYS`,
`SYNC_SCREEN_VERSIONS` — see [.env.example](.env.example). Senate texts stay **on request only**;
the sync never bulk-imports them.

### Turn on AI reasoning (Claude)

Without a key the app runs a rule-based engine that flags provisions but cannot weigh
safeguards. To use Claude:

```bash
cp .env.example .env.local   # then put your ANTHROPIC_API_KEY in .env.local
```

`.env.local` is git-ignored — never commit it. Defaults: model `claude-opus-5-5`, effort
`high`, server-side fallback enabled if the model declines a request (`LEX_MODEL`,
`LEX_EFFORT` to override).

### Refresh the source snapshots

```bash
npm run ingest:corpus        # constitutional texts
npm run ingest:decisions     # decisions (append paths like 2023/2023850DC)
npm run ingest:an            # bills (pass UIDs or URLs)
node scripts/ingest-senat.mjs  # Senate track of transmitted bills (paused: Senate on request only)
npm run db:reset             # then restart to rebuild the database
```

## How an analysis works (spec §6)

1. **Retrieve** (`src/lib/retrieval.ts`): explicit citations + a legal-concept taxonomy
   (`src/lib/concepts.ts`, spec §7.2) + French full-text search (SQLite FTS5) over the
   constitution and decision paragraphs. The trace is stored and shown.
2. **Reason** (`src/lib/analysis/claude.ts`): Claude receives only a *source pack*
   (`pack.ts`): the article, the explanatory memorandum, the retrieved constitutional
   articles and decision passages. It is told to use nothing else and must return a
   schema-validated note (`schema.ts`). The pack is stored with each analysis and shown
   on screen ("What the engine read").
3. **Verify** (`src/lib/analysis/verify.ts`, `citations.ts`): deterministic, against the
   pack only. A finding is excluded if its constitutional reference wasn't supplied, if
   any quotation isn't verbatim in the supplied text, or if its prose mentions any legal
   source (article, decision, statute, code, court, treaty, EU law) that can't be traced
   to the pack. `npm run test:grounding` feeds fabricated outputs to these checks.
   What no check can prove is that the *interpretation* is right — hence step 4.
4. **Review**: only the *legal adviser* role can approve / request changes / reject.
   The AI never sets a validated status.

Also: immutable text versions (DB trigger), word-level version diff, printable report
(PDF via the browser) + CSV export, hash-chained append-only audit log, model-run log.

## Public read-only demo

A shareable version for people to look at: no accounts, no AI key on the server,
nothing can be imported, analysed or reviewed. Set `SCHUMAN_PUBLIC_DEMO=1` at **build
and run** time. Every visitor is an anonymous read-only viewer, a disclaimer banner
states the site is independent of the Assemblée nationale and the Conseil
constitutionnel, and search engines are asked not to index it.

The demo reads `data/public/schuman-lex-public.db`, a snapshot of your working
database containing **only**:
- official texts (pasted working texts and pasted versions are removed);
- analyses a legal adviser **approved** (drafts, rejected and unverified ones are removed);
- the constitutional corpus and decisions.

AI run records and the internal activity log are removed, and the snapshot is dated.

**Workflow**

1. Locally (normal mode): run the analyses, then switch to *Parliamentary legal adviser*
   and approve the ones you want to publish.
2. `npm run demo:snapshot` — writes `data/public/schuman-lex-public.db`.
3. Check it: `npm run demo:build && npm run demo:start` → http://localhost:3000
4. Commit the snapshot and push to a **private** GitHub repository (check first that
   no `.env*` file other than `.env.example` is included).
5. On Vercel: import the repository, add the environment variable
   `SCHUMAN_PUBLIC_DEMO=1` (do **not** add `ANTHROPIC_API_KEY`), Node.js 22.x or 24.x,
   deploy. `vercel.json` pins the functions to Paris (`cdg1`).
6. To update the public site: approve more analyses → step 2 → commit → push.

## Online workspace on Vercel (full functionality, secret link)

Everyone with the link can import, analyse and approve, with no accounts. The
reviewer types their name, which is recorded with each approval.

**Why these services:** Vercel runs the app for free (Hobby plan, non-commercial use
only; Pro is $20/month if this is work for a company). Vercel's disk is temporary, so
the database lives in **Turso** (free tier, EU region).

**Setup**

1. Create a **private** GitHub repository and push this folder. `.env*` stays ignored
   except `.env.example`.
2. Turso: sign up at turso.tech, create a database in an EU region (e.g. Frankfurt),
   then copy its URL and create an auth token.
3. Create the secret link key locally: `openssl rand -base64 32`. Keep it out of git.
4. Vercel: sign up with GitHub → **Add New → Project** → import the repository. Under
   **Environment Variables** add:
   - `ACCESS_KEY` — the key from step 3
   - `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` — from step 2
   - `ANTHROPIC_API_KEY` — optional; without it analyses use the rule-based engine
   - `DAILY_AI_LIMIT` — optional, default 30 paid analyses per day for everyone
5. Deploy. Open `https://<your-project>.vercel.app/?key=<ACCESS_KEY>` once. The app
   creates the database and loads the constitutional texts, decisions and bills
   (first visit takes a few seconds). Then share that link.

**Protection**
- Without the key, every page and action returns a locked screen. The key is compared
  in constant time; the browser then holds only a hash of it, for 30 days.
- Every data-changing action checks the same cookie again.
- AI analyses stop at `DAILY_AI_LIMIT` per UTC day; the slot is taken before the call,
  so retries cannot bypass it.
- If the link is shared too widely: change `ACCESS_KEY` in Vercel and redeploy. Old
  links and cookies stop working.

**Limits to know**
- Anyone with the link has full edit rights, including approving analyses.
- The Anthropic and Turso keys live only in Vercel's environment settings.
- The app refuses to start on Vercel without `TURSO_DATABASE_URL`, so it cannot
  silently save to temporary storage.

Local development keeps working without any of these variables (`data/schuman-lex.db`).

## Before this goes anywhere beyond a laptop

- **Access control**: the online workspace uses a shared secret link, with no
  individual accounts or audit by person beyond the reviewer's typed name. Add
  institutional SSO (OIDC + MFA) before loading any non-public material.
- **Database**: SQLite is fine for the demo; the schema (`src/lib/schema.ts`, SQL held in a string) maps 1:1
  to PostgreSQL + pgvector for the Vercel + Scaleway architecture in the spec. A Vercel
  deployment cannot use the local SQLite file.
- **Corpus**: decisions are a curated set; the production connector should read the full
  CONSTIT dataset (data.gouv.fr). Légifrance (PISTE) needs registered credentials — keep
  them in a secret manager.
- **Repository**: keep it private; confirm `.env*` stays ignored before any push.
