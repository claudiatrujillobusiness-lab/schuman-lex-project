import Link from "next/link";
import { getEuProcedure } from "@/lib/queries";
import { isEuProcedureStale, refreshEuProcedure } from "@/lib/eu-procedure";
import { checkEuProcedure } from "@/app/actions";
import { isPublicDemo } from "@/lib/mode";
import { formatDate, formatDateTime } from "@/lib/text";
import links from "../../data/eu/procedure-links.json";
import { t, type Lang } from "@/lib/lang";

// EU procedures linked to a French bill (data/eu/procedure-links.json). Shows the stored status
// from the European Parliament API, refreshed automatically when it is older than a week (or
// missing); a manual check stays available. The public demo shows its stored snapshot only.
type EuLink = { process_id: string; why: string; link?: string };
const LINKS = (links as unknown as { bills: Record<string, { procedures: EuLink[] }> }).bills;

export async function EuProcedurePanel({ uid, dossierId, lang = "fr" }: { uid: string; dossierId: number; lang?: Lang }) {
  const procedures = LINKS[uid]?.procedures ?? [];
  if (procedures.length === 0) return null;
  const demo = isPublicDemo();
  const back = `/dossiers/${dossierId}`;
  return (
    <div data-tour="eu" className="border-t border-slate-100 px-5 py-4 text-sm">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t(lang, "EU procedures to check alongside this bill")}</p>
      <ul className="space-y-3">
        {await Promise.all(procedures.map(async (p) => {
          let row = await getEuProcedure(p.process_id);
          if (!demo && (!row || isEuProcedureStale(row.fetched_at))) {
            row = await refreshEuProcedure(p.process_id) ?? row;
          }
          const s = row ? JSON.parse(row.summary) as { label: string | null; title_en: string | null; title_fr: string | null; current_stage: string | null; last_activity: string | null; in_scope: boolean; events: unknown[] } : null;
          return (
            <li key={p.process_id} className="rounded-md border border-slate-200 px-3 py-2">
              <p className="font-medium text-navy-900">{s ? `${s.title_fr ?? s.title_en ?? s.label}` : `${t(lang, "Procedure")} ${p.process_id}`}{s?.label ? <span className="font-normal text-slate-500"> · {s.label}</span> : null}</p>
              <p className="mt-0.5 text-xs text-slate-600">{p.why}</p>
              {s && row ? (
                <p className="mt-1 text-xs text-slate-600">
                  {t(lang, "Stage")}: {s.current_stage ?? t(lang, "not stated")} · {t(lang, "Last activity")}: {s.last_activity ? formatDate(s.last_activity) : t(lang, "none")} · {s.in_scope ? t(lang, "in scope") : t(lang, "outside scope")} · {t(lang, "checked")} {formatDateTime(row.fetched_at)}{" "}
                  <Link href={`/?ref=${encodeURIComponent(p.process_id)}#eu`} className="text-navy-700 hover:underline">{t(lang, "Details")}</Link>
                  {p.link && <>{" · "}<a href={p.link} target="_blank" rel="noreferrer" className="text-navy-700 hover:underline">{t(lang, "Text on EUR-Lex")} ↗</a></>}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500">{t(lang, "Not checked yet.")}</p>
              )}
              {!demo && (
                <form action={checkEuProcedure} className="mt-2">
                  <input type="hidden" name="process" value={p.process_id} />
                  <input type="hidden" name="back" value={back} />
                  <button className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-navy-900 hover:bg-navy-50">{row ? t(lang, "Refresh from the Parliament API") : t(lang, "Check with the Parliament API")}</button>
                </form>
              )}
            </li>
          );
        }))}
      </ul>
    </div>
  );
}
