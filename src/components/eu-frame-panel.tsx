import { t, type Lang } from "@/lib/lang";
import { eurLexUrl } from "@/lib/connectors/eurlex.mjs";
import type { EuAnalysisRow } from "@/lib/queries";

// EU frame panel (EUR-Lex): the stored dossier-level screening of the law
// against the EU legal order. Server component — no client JS needed.
// EUR-Lex quotations stay in their original language (owner rule).

const DOT: Record<string, string> = {
  compatible_on_evidence: "bg-emerald-600",
  potential_concern: "bg-gold-500",
  significant_concern: "bg-red-600",
  insufficient_information: "bg-slate-300",
};

export const RELATION_LABEL: Record<string, { en: string; fr: string }> = {
  implementation: { en: "Implementation", fr: "Mise en œuvre" },
  complementary: { en: "Complementary", fr: "Complémentaire" },
  potential_conflict: { en: "Potential conflict", fr: "Tension à examiner" },
  conflict: { en: "Conflict", fr: "Incompatibilité" },
  insufficient_information: { en: "Insufficient information", fr: "Informations insuffisantes" },
};

type Evidence = { quotation: string; location: string; verified: boolean };

export function EuFramePanel({ rows, lang }: { rows: EuAnalysisRow[]; lang: Lang }) {
  if (rows.length === 0) return null;
  return (
    <div className="border-t border-slate-100 px-5 py-4 text-sm">
      <p className="mb-1 font-medium text-navy-900">{t(lang, "EU frame (EUR-Lex)")}</p>
      <p className="mb-3 text-xs text-slate-500">{t(lang, "Screening of the whole law against the EU legal order: directives, regulations, treaties and the Charter of Fundamental Rights. Each CELEX has been verified on EUR-Lex; law quotations are checked verbatim. AI-generated, published without human approval.")}</p>
      <div className="space-y-3">
        {rows.map((r) => {
          const evidence = (JSON.parse(r.evidence) as Evidence[]).filter((e) => e.verified);
          const limitations = JSON.parse(r.limitations) as string[];
          return (
            <div key={r.id} className="rounded-md border border-slate-200 p-3">
              <p className="flex flex-wrap items-center gap-2">
                <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${DOT[r.classification] ?? "bg-slate-300"}`} />
                <span className="font-serif text-navy-900">{r.instrument_title}</span>
                <span className="text-xs text-slate-500">· {RELATION_LABEL[r.relation]?.[lang] ?? r.relation}</span>
                <a href={eurLexUrl(r.celex)} target="_blank" rel="noreferrer" className="ml-auto text-xs text-navy-700 underline underline-offset-2 hover:text-navy-900">
                  CELEX {r.celex} ↗
                </a>
              </p>
              <p className="mt-1.5 leading-relaxed text-slate-700">{r.summary}</p>
              {r.reasoning && <details className="mt-1.5"><summary className="cursor-pointer text-xs font-medium text-navy-800">{t(lang, "Legal reasoning")}</summary><p className="mt-1.5 rounded bg-navy-50 px-3 py-2 text-navy-900">{r.reasoning}</p></details>}
              {evidence.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  {evidence.map((e, i) => (
                    <blockquote key={i} className="border-l-2 border-gold-500/70 pl-3 italic text-slate-700">
                      « {e.quotation} »
                      <footer className="mt-0.5 not-italic text-xs text-slate-500">{e.location} — {t(lang, "verified against the text of the law")}</footer>
                    </blockquote>
                  ))}
                </div>
              )}
              {limitations.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs text-slate-500">{limitations.map((l, i) => <li key={i}>⚠ {l}</li>)}</ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
