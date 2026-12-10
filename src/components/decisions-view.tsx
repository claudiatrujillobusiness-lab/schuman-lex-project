import Link from "next/link";
import { connection } from "next/server";
import { getDecision, listDecisions } from "@/lib/queries";
import { Badge, Card, CardHeader } from "@/components/ui";
import { formatDate } from "@/lib/text";

/** Conseil constitutionnel decisions: a list with the full text of the selected decision. */
export async function DecisionsView({ d, basePath }: { d?: string; basePath: string }) {
  await connection();
  const decisions = await listDecisions();
  const selected = d ? await getDecision(d) : null;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <Card>
        <CardHeader title={`${decisions.length} décisions`} />
        <ul className="divide-y divide-slate-100">
          {decisions.map((x) => (
            <li key={x.id}>
              <Link href={`${basePath}&d=${encodeURIComponent(x.id)}`} className={`block px-5 py-3 ${selected?.id === x.id ? "bg-navy-50" : "hover:bg-slate-50"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-navy-900">n° {x.number}</span>
                  <Badge tone={x.decision_type === "QPC" ? "gold" : "blue"}>{x.decision_type}</Badge>
                  <span className="text-xs text-slate-500">{formatDate(x.decision_date)}</span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">{x.law_title}</p>
                <p className="mt-0.5 text-xs text-slate-500">{x.outcome}</p>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <div className="min-w-0">
        {selected ? (
          <Card>
            <CardHeader title={<span className="font-serif text-[26px] leading-tight">{selected.title}</span>} subtitle={selected.law_title}
              action={<a href={selected.url} target="_blank" rel="noreferrer" className="text-sm text-navy-700 hover:underline">Texte officiel ↗</a>} />
            <div className="space-y-4 px-5 py-4">
              <div className="flex flex-wrap gap-1.5"><Badge tone="blue">{selected.decision_type}</Badge><Badge>{selected.outcome}</Badge></div>
              {selected.topics.length > 0 && (
                <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Thèmes du sommaire du Conseil</p>
                  <div className="flex flex-wrap gap-1.5">{selected.topics.map((t) => <Badge key={t} tone="grey">{t}</Badge>)}</div></div>
              )}
              <div className="legal-text max-h-[70vh] overflow-y-auto border-t border-slate-100 pt-4 text-sm text-slate-800">{selected.full_text}</div>
              <p className="text-xs text-slate-400">Consulté le {formatDate(selected.retrieved_at)} · sha256 {selected.checksum.slice(0, 16)}…</p>
            </div>
          </Card>
        ) : <Card className="p-8 text-center text-sm text-slate-500">Sélectionnez une décision pour lire son texte intégral.</Card>}
      </div>
    </div>
  );
}
