# Translation tracker (English → French)

Status as of 2026-12-01. Scan method: all `t(lang, "…")` keys checked against `src/lib/fr.ts`; hard-coded JSX text checked by a line scan; stored analysis text counted in `data/schuman-lex.db`. The line scan is a heuristic and can miss strings in attributes or constants.

## 1. Interface strings

| Area | Status | Pending |
|---|---|---|
| All `t()` strings (113 keys) | Done: every key has a French entry in `src/lib/fr.ts` | 0 |
| Dashboard, dossier, report, review, compare, admin, constitution pages | Done (French text) | 0 |
| Analysis badges (classification, status, light) | Done via `t()` | 0 |
| `src/components/eu-check-panel.tsx:36` "EU procedure reference" | English | 1 string |
| `src/proxy.ts:27` "This workspace is private. Open the link you were sent to continue." (login gate) | English | 1 string |
| Retrieval trace on article page (`src/lib/retrieval.ts`: "explicitly cited in the text", "full-text match", "full-text similarity with the provision", "matches the constitutional principles involved", "Council's own abstract topics match", " (from explanatory memorandum)") | English, shown under "Trace de recherche" | 6 strings |
| `src/components/monitor-list.tsx` (not imported anywhere) | English, dead code | 6 strings; delete candidate |

Interface total still in English: **8 visible strings** (plus 6 dead-code strings).

## 2. Stored analysis content (English, written by the AI before the default changed)

| Item | Rows | Characters |
|---|---|---|
| Analysis summaries (`legal_analyses.summary`) | 44 | 65,971 |
| Analysis limitations (`legal_analyses.limitations`) | 44 | 50,678 |
| Legal concepts (`legal_analyses.legal_concepts`) | 44 | 21,211 |
| Finding reasoning (`analysis_findings.reasoning`) | 162 | 160,365 |
| Finding arguments (conflict and compatibility) | 162 | 144,910 |
| Missing safeguards and questions | 162 | 93,387 |
| Finding principles | 162 | 18,251 |

Total pending: **≈ 555,000 characters** (≈ 90,000 words) across 44 analyses and 162 findings. Not counted: `analysis_findings.decisions` and `verification_notes`.

Fix: re-run the 44 analyses with the French default (paid AI calls, daily limit applies). Not done yet; awaiting approval.

## 3. Left in English on purpose

- EU procedure data from the European Parliament API (user decision: keep English).
- Concept labels in `src/lib/concepts.ts` (27 entries): used as input to the AI prompt, not shown directly.
- Official French texts (bills, Constitution, Council decisions): French by source.

## Summary

- Interface: 8 visible English strings, plus 6 in dead code.
- Content: 44 analyses and 162 findings, ≈ 555,000 characters, all in English.
