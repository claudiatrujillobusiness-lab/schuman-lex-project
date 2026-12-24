import { db } from "@/lib/db";
import { Badge, Card, CardHeader, Empty } from "@/components/ui";
import { checkEuProcedure } from "@/app/actions";
import { processIdOf } from "@/lib/connectors/ep.mjs";
import { EU_FROM, EU_TO } from "@/lib/scope-dates";
import { formatDate, formatDateTime } from "@/lib/text";
import { isPublicDemo } from "@/lib/mode";

type Summary = {
  label: string | null; type: string | null; title_en: string | null; title_fr: string | null;
  current_stage: string | null; in_scope: boolean; last_activity: string | null;
  events: { date: string | null; activity: string | null; stage: string | null }[];
  committees: { committee: string; role: string | null }[];
};

const ROLE: Record<string, string> = {
  COMMITTEE_LEAD: "Commission compétente au fond", COMMITTEE_OPINION: "Avis", COMMITTEE_BUDGETARY_ASSESSMENT: "Avis budgétaire",
  RAPPORTEUR_CO: "Co-rapporteur", RAPPORTEUR_OPINION: "Rapporteur pour avis", RAPPORTEUR_SHADOW_OPINION: "Rapporteur fictif pour avis",
};
const ERRORS: Record<string, string> = {
  invalid: "Saisissez une référence telle que 2026/0286(COD).",
  notfound: "L'API du Parlement européen ne contient aucune procédure avec cette référence.",
  unavailable: "L'API du Parlement européen est injoignable. Réessayez plus tard.",
};

export async function EuCheckPanel({ raw, error }: { raw: string; error: string }) {
  const id = processIdOf(raw);
  const row = id ? await (await db()).get<{ summary: string; fetched_at: string }>("SELECT summary, fetched_at FROM eu_procedures WHERE process_id = ?", id) : undefined;
  const s = row ? (JSON.parse(row.summary) as Summary) : null;

  return (
    <div className="space-y-6">
      <p className="text-sm italic text-slate-600">Saisissez une référence de procédure, par exemple 2026/0286(COD) (le KIDS Act européen), dans la case ci-dessous, puis cliquez sur Rechercher.</p>
      <Card className="p-5">
        <form method="get" action="/" className="flex flex-wrap gap-2">
          <label htmlFor="ref" className="sr-only">Référence de procédure UE</label>
          <input id="ref" name="ref" defaultValue={raw} placeholder="2026/0286(COD)"
            className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" />
          <button className="rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-800">Rechercher</button>
        </form>
      </Card>

      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{ERRORS[error] ?? "La vérification a échoué."}</p>}


      {id && !s && !error && (
        <Card className="p-5">
          <p className="text-sm text-slate-700">Pas encore vérifiée. La vérification envoie une requête à l'API du Parlement européen pour cette procédure.</p>
          {!isPublicDemo() && (
            <form action={checkEuProcedure} className="mt-3">
              <input type="hidden" name="process" value={id} />
              <button className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-navy-900 hover:bg-navy-50">Vérifier auprès de l'API du Parlement</button>
            </form>
          )}
        </Card>
      )}

      {s && row && (
        <Card>
          <CardHeader title={<span className="font-serif text-[26px] leading-tight">{s.title_en ?? s.label ?? id}</span>}
            subtitle={<>{s.label}{s.type ? ` · ${s.type}` : ""} · vérifié le {formatDateTime(row.fetched_at)}</>}
            action={s.in_scope ? <Badge tone="blue">Dans le périmètre</Badge> : <Badge tone="grey">Hors périmètre</Badge>} />
          <div className="space-y-4 px-5 py-4 text-sm">
            {!s.in_scope && (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                Aucune activité entre le {formatDate(EU_FROM)} et le {formatDate(EU_TO)} : cette procédure n'est pas dans le périmètre.
              </p>
            )}
            <p><span className="text-slate-500">Stade actuel :</span> {s.current_stage ?? "non indiqué"}</p>
            <p><span className="text-slate-500">Dernière activité :</span> {s.last_activity ? formatDate(s.last_activity) : "aucune enregistrée"}</p>

            {s.events.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Activités</p>
                <ul className="divide-y divide-slate-100">
                  {s.events.map((e, i) => (
                    <li key={i} className="py-1.5">{e.date ? formatDate(e.date) : "undated"} · {e.activity ?? "activity"}{e.stage ? ` · ${e.stage}` : ""}</li>
                  ))}
                </ul>
              </div>
            )}

            {s.committees.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Commissions et rôles</p>
                <ul className="divide-y divide-slate-100">
                  {s.committees.map((c, i) => (
                    <li key={i} className="py-1.5">{c.committee} · {ROLE[c.role ?? ""] ?? c.role ?? "role not stated"}</li>
                  ))}
                </ul>
              </div>
            )}

            {!isPublicDemo() && (
              <form action={checkEuProcedure}>
                <input type="hidden" name="process" value={id ?? ""} />
                <button className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-navy-900 hover:bg-navy-50">Actualiser depuis l'API du Parlement</button>
              </form>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
