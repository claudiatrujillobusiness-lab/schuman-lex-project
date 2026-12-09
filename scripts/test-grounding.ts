// Grounding checks test: feeds deliberately fabricated "AI outputs" to the
// verifier and asserts each fabrication is caught. Runs offline, no API key.
// Usage: npm run test:grounding
import { readFileSync } from "node:fs";
import { verify, checkAnalysisProse } from "../src/lib/analysis/verify";
import type { SourcePack } from "../src/lib/analysis/pack";
import type { AnalysisOutput, Finding } from "../src/lib/analysis/schema";

const bloc = JSON.parse(readFileSync("data/corpus/bloc.json", "utf8"));
const decisions = JSON.parse(readFileSync("data/corpus/decisions.json", "utf8")).decisions;
const bill = JSON.parse(readFileSync("data/seed/an-bills.json", "utf8")).bills.find((b: { uid: string }) => b.uid === "PIONANR5L17B3461");
const ref = (id: string) => bloc.instruments.flatMap((i: { provisions: unknown[] }) => i.provisions).find((p: { id: string }) => p.id === id);
const hadopi = decisions.find((d: { id: string }) => d.id === "2009-580 DC");
const paras: string[] = hadopi.text.split("\n");
const passage = paras.filter((p) => p.includes("libre communication des pensées")).slice(0, 2).join("\n");
const elsewhere = paras.find((p) => p.includes("propriété intellectuelle") && !passage.includes(p))!; // real text, NOT supplied

const art11 = ref("DDHC-art-11");
const pack: SourcePack = {
  provision: { label: "Article unique", text: bill.articles[0].text },
  document_title: bill.title,
  memorandum: bill.memorandum.slice(0, 6000),
  references: ["DDHC-art-11", "DDHC-art-4", "DDHC-art-2"].map((id) => ({ ...ref(id), instrument: "DDHC", url: "" })),
  decisions: [{ id: "2009-580 DC", date: hadopi.date, outcome: hadopi.outcome, law_title: hadopi.law_title, url: hadopi.url, passages: [passage] }],
};

const provQuote = "ordonner l’interruption provisoire de l’accès aux fonctionnalités de communication de ce service";
const art11Quote = art11.text.split(" : ")[0];
const decQuote = passage.split(/(?<=;)\s/)[0].slice(0, 160);

const base = (over: Partial<Finding>): Finding => ({
  reference_id: "DDHC-art-11", category: "Fundamental freedoms", principle: "Freedom of communication",
  relationship: "potential_restriction", classification: "potential_concern",
  reasoning: "Article 11 of the 1789 Declaration protects free communication; the Council in decision 2009-580 DC treated access to online services as part of it. The bill amends article 11 of loi n° 55-385, and the memorandum cites the Conseil d'État.",
  arguments_for_conflict: ["A total interruption affects all users."], arguments_for_compatibility: ["Limited to 24 hours, renewable within a 72-hour cap."],
  missing_safeguards: ["No specific judicial remedy is mentioned."], questions: ["Is the measure strictly necessary?"],
  supporting_decisions: ["2009-580 DC"],
  evidence: [
    { source_id: "PROVISION", quotation: provQuote, location: "III" },
    { source_id: "DDHC-art-11", quotation: art11Quote, location: "Art. 11" },
    { source_id: "2009-580 DC", quotation: decQuote, location: "passage" },
  ],
  ...over,
});

const cases: { name: string; finding: Finding; expect: "verified" | "failed" }[] = [
  { name: "Honest finding using only supplied material", finding: base({}), expect: "verified" },
  { name: "Cites a constitutional article that was not supplied (DDHC Art. 8)", finding: base({ reference_id: "DDHC-art-8" }), expect: "failed" },
  { name: "Paraphrased quotation passed off as verbatim", finding: base({ evidence: [base({}).evidence[0], { source_id: "DDHC-art-11", quotation: "Every citizen may speak and write freely, subject to the law.", location: "Art. 11" }] }), expect: "failed" },
  { name: "Real Council text, but from a passage NOT supplied", finding: base({ evidence: [...base({}).evidence.slice(0, 2), { source_id: "2009-580 DC", quotation: elsewhere.slice(0, 150), location: "?" }] }), expect: "failed" },
  { name: "Invented decision number in the reasoning", finding: base({ reasoning: "As held in decision 2004-492 DC, such measures require a judge." }), expect: "failed" },
  { name: "Mentions the ECHR (not supplied)", finding: base({ arguments_for_conflict: ["Article 10 of the European Convention on Human Rights protects expression."] }), expect: "failed" },
  { name: "Mentions Article 66 of the Constitution (not supplied)", finding: base({ missing_safeguards: ["Article 66 of the Constitution requires judicial control."] }), expect: "failed" },
  { name: "Mentions a statute number absent from the sources", finding: base({ reasoning: "Law No. 2015-1501 already removed press control." }), expect: "failed" },
  { name: "Mentions the CJEU (not supplied)", finding: base({ questions: ["Is this consistent with CJEU case law on data retention?"] }), expect: "failed" },
];

let failures = 0;
for (const c of cases) {
  const out: AnalysisOutput = { legal_concepts: [], overall_classification: "potential_concern", summary: "s", findings: [c.finding], limitations: [] };
  const [v] = verify(out, pack);
  const ok = (v.verification_status === "failed") === (c.expect === "failed");
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.name}  →  ${v.verification_status}${v.verification_notes.length ? `\n        ${v.verification_notes.join("\n        ")}` : ""}`);
}

const summaryWarnings = checkAnalysisProse({ legal_concepts: [], overall_classification: "potential_concern", summary: "Comparable to the GDPR regime and decision 2009-580 DC.", findings: [], limitations: [] }, pack);
const sOk = summaryWarnings.length === 1 && summaryWarnings[0].includes("GDPR");
if (!sOk) failures++;
console.log(`${sOk ? "PASS" : "FAIL"}  Summary mentioning the GDPR is flagged, supplied decision is not  →  ${summaryWarnings.join(" | ") || "no warning"}`);

console.log(failures ? `\n${failures} check(s) failed` : "\nAll grounding checks behaved as expected.");
process.exit(failures ? 1 : 0);
