import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDossier, getTricoteusesRecord, listEuAnalyses, listProvisions, type TricoteusesRecord } from "@/lib/queries";
import { EuFramePanel } from "@/components/eu-frame-panel";
import { Badge, ButtonLink, Card, CardHeader, ClassificationBadge, LightBadge, Loading, PageHeader, StatusBadge } from "@/components/ui";
import { billLight } from "@/lib/concepts";
import { currentLang } from "@/lib/lang-server";
import { t, type Lang } from "@/lib/lang";
import { ScreenForm } from "@/components/forms";
import { FLAG_SCORE } from "@/lib/analysis/triage";
import { EuProcedurePanel } from "@/components/eu-procedure-panel";
import euData from "../../../../data/eu/comparison.json";

type EuItem = { instrument: string; status: string; quote?: string; location?: string; comparison?: string; url?: string };
type EuBill = { label: string; in_force: EuItem[]; procedure: EuItem[]; proposal: EuItem[]; leads?: string[]; note?: string };
const EU = euData as unknown as { reviewed: string; bills: Record<string, EuBill> };

function EuComparison({ uid, lang = "fr" }: { uid: string; lang?: Lang }) {
  const bill = EU.bills[uid];
  if (!bill) return null;
  const stages = [
    { key: "in_force", title: "1 · Adopté et en vigueur" },
    { key: "procedure", title: "2 · En discussion au Parlement européen ou au Conseil" },
    { key: "proposal", title: "3 · Propositions de la Commission ou travaux en préparation" },
  ] as const;
  return (
    <div className="border-t border-slate-100 px-5 py-4 text-sm">
      <p className="mb-3 font-medium text-navy-900">Comparaison avec le droit de l'UE</p>
      <div className="space-y-4">
        {stages.map((s) => {
          const items = bill[s.key];
          return (
            <div key={s.key}>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{s.title}</p>
              {items.length === 0 ? <p className="mt-1 text-slate-600">Aucun identifié.</p> : items.map((it) => (
                <div key={it.instrument} className="mt-2 rounded-md border border-slate-200 p-3">
                  <p className="font-serif text-navy-900">{it.instrument}</p>
                  <p className="mt-1 text-xs text-slate-500">{it.status}</p>
                  {it.quote && (
                    <blockquote className="mt-2 border-l-2 border-gold-500/70 pl-3 italic text-slate-700">
                      « {it.quote} »
                      <footer className="mt-1 not-italic text-xs text-slate-500">{it.location}</footer>
                    </blockquote>
                  )}
                  {it.comparison && <p className="mt-2 rounded bg-navy-50 px-3 py-2 text-navy-900">{it.comparison}</p>}
                  {it.url && <p className="mt-2 text-xs"><a href={it.url} target="_blank" rel="noreferrer" className="text-navy-700 underline underline-offset-2 hover:text-navy-900">Texte intégral sur EUR-Lex ↗</a></p>}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {bill.leads && bill.leads.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Pistes non encore vérifiées</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-600">{bill.leads.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      )}
      {bill.note && <p className="mt-3 text-slate-600">{bill.note}</p>}
      <p className="mt-3 text-xs text-slate-500">Relu le {EU.reviewed}. Citations vérifiées mot pour mot par rapport aux textes européens enregistrés. Ce n'est pas un avis juridique.</p>
    </div>
  );
}
import { PasteForm } from "@/components/forms";
import { checkForUpdates } from "@/app/actions";
import { formatDate, formatDateTime, sentenceParagraphs } from "@/lib/text";
import { can, currentUser } from "@/lib/session";

/** Procedural history from the Tricoteuses Parlement API. Facts only, no legal assessment. */
function LegislativeSteps({ record, lang = "fr" }: { record: TricoteusesRecord | null; lang?: Lang }) {
  if (!record) return null;
  return (
    <div className="border-t border-slate-100 px-5 py-4 text-sm">
      <p className="mb-1 font-medium text-navy-900">Étapes législatives</p>
      <p className="mb-3 text-xs text-slate-500">
        Dossier n° {record.dossier_number ?? "—"}{record.procedure ? ` · ${record.procedure}` : ""}{record.dossier_status ? ` · Statut : ${record.dossier_status}` : ""}
        {record.last_act_on ? ` · Dernier acte le ${formatDate(record.last_act_on)}` : ""}
      </p>
      {record.senat_signet && (
        <p className="mb-3 text-xs text-slate-600">
          Référence au Sénat : {record.senat_signet}
          {record.senat_url && <> · <a className="text-navy-700 underline" href={record.senat_url} target="_blank" rel="noreferrer">senat.fr ↗</a></>}
        </p>
      )}
      {record.steps.length === 0 ? <p className="text-slate-600">Aucune étape législative enregistrée.</p> : (
        <details open={record.steps.length <= 20} className="mb-1">
        <summary className="mb-2 cursor-pointer text-xs font-medium text-navy-900">{record.steps.length} étapes législatives (Assemblée nationale et Sénat)</summary>
        <ol className="space-y-2">
          {record.steps.map((s, i) => (
            <li key={`${s.uid}-${i}`} className="grid gap-1 md:grid-cols-[7rem_4rem_1fr]">
              <span className="text-slate-600">{s.date ? formatDate(s.date) : "—"}</span>
              <span className="text-xs text-slate-500">{s.chamber ?? ""}</span>
              <span className="text-navy-900">
                {s.label}
                {s.conseil && (
                  <span className="block text-xs text-slate-600">
                    Décision du Conseil constitutionnel n° {s.conseil.number}{s.conseil.decision ? `: ${s.conseil.decision}` : ""}
                    {s.conseil.url && <> · <a className="text-navy-700 underline" href={s.conseil.url} target="_blank" rel="noreferrer">texte de la décision ↗</a></>}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
        </details>
      )}
      <p className="mt-3 text-xs text-slate-500">
        Source : API Parlement de Tricoteuses (Etalab 2.0), consulté le {formatDate(record.fetched_at)} ·{" "}
        <a className="underline" href={record.dossier_url} target="_blank" rel="noreferrer">dossier sur Tricoteuses ↗</a>
      </p>
    </div>
  );
}

export default function DossierPage(props: PageProps<"/dossiers/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Dossier {...props} />
    </Suspense>
  );
}

async function Dossier({ params, searchParams }: PageProps<"/dossiers/[id]">) {
  await connection();
  const lang = await currentLang();
  const { id } = await params;
  const sp = await searchParams;
  const data = await getDossier(Number(id));
  if (!data) notFound();
  const user = await currentUser();
  const { dossier, documents } = data;
  // Load the selected version's articles for each document before rendering.
  const provisionsByVersion = new Map<number, Awaited<ReturnType<typeof listProvisions>>>();
  for (const doc of documents) {
    const selected = doc.versions.find((v) => String(v.id) === sp.v)
      ?? [...doc.versions].reverse().find((v) => !v.is_demo) ?? doc.versions[doc.versions.length - 1];
    if (selected) provisionsByVersion.set(selected.id, await listProvisions(selected.id));
  }
  const euRows = await listEuAnalyses(dossier.id);
  const triByDoc = new Map<string, TricoteusesRecord | null>();
  for (const doc of documents) triByDoc.set(doc.uid, await getTricoteusesRecord(doc.uid));
  return (
    <>
      <PageHeader eyebrow={<Link href="/#dossiers" className="hover:underline">{t(lang, "Legislative dossiers")}</Link>} title={dossier.short_title || dossier.title}
        actions={<>
          <ButtonLink href={`/reports/${dossier.id}`} variant="primary">{t(lang, "Constitutional report")}</ButtonLink>
        </>}>
        <p className="first-letter:uppercase">{dossier.title}</p>
        <p className="mt-1 text-xs text-slate-500">{t(lang, "Dossier")} {dossier.dossier_ref}{dossier.legislature ? ` · ${dossier.legislature}e législature` : ""} · {dossier.chamber ?? "Assemblée nationale"}</p>
      </PageHeader>

      <div className="space-y-6">
        {documents.map((doc) => {
          const selected = doc.versions.find((v) => String(v.id) === sp.v)
            ?? [...doc.versions].reverse().find((v) => !v.is_demo) ?? doc.versions[doc.versions.length - 1];
          const provisions = selected ? provisionsByVersion.get(selected.id) ?? [] : [];
          const verdict = billLight(provisions.map((p) => p.last_class));
          return (
            <Card key={doc.id}>
              <CardHeader
                title={<span>{doc.document_type}{doc.number ? ` n° ${doc.number}` : ""}</span>}
                subtitle={<>UID {doc.uid} · {t(lang, "tabled")} {formatDate(doc.publication_date)}{doc.url && <> · <a className="text-navy-700 hover:underline" href={doc.url} target="_blank" rel="noreferrer">{t(lang, "official page")} ↗</a></>}</>}
                action={
                  <div className="flex flex-wrap gap-2">
                    <LightBadge light={verdict.light} lang={lang} detail={`${verdict.analysed}/${verdict.total} ${t(lang, "articles analysed")}`} />
                    {doc.versions.length > 1 && <ButtonLink href={`/compare?doc=${doc.id}`}>{t(lang, "Compare versions")}</ButtonLink>}
                    {(doc.source_id === "an-opendata" || doc.source_id === "senat") && can.importTexts(user.role) && (
                      <form action={checkForUpdates}><input type="hidden" name="documentId" value={doc.id} />
                        <button className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-navy-900 hover:bg-navy-50">{t(lang, "Check for new version")}</button>
                      </form>
                    )}
                  </div>
                } />
              <div className="border-b border-slate-100 px-5 py-3">
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">{t(lang, "Versions (immutable)")}</p>
                <div className="flex flex-wrap gap-2">
                  {doc.versions.map((v) => (
                    <Link key={v.id} href={`/dossiers/${dossier.id}?v=${v.id}`}
                      className={`rounded-md border px-3 py-1.5 text-xs ${v.id === selected?.id ? "border-navy-700 bg-navy-50 text-navy-900" : "border-slate-200 text-slate-600 hover:border-navy-700/30"}`}>
                      <span className="font-semibold">V{v.version_number}</span> · {v.label}
                      {v.is_demo ? <span className="ml-1 text-amber-700">({t(lang, "demo")})</span> : null}
                      <span className="block text-[11px] text-slate-400">{t(lang, "collected")} {formatDateTime(v.collected_at)} · sha256 {v.checksum.slice(0, 10)}…</span>
                    </Link>
                  ))}
                </div>
                {selected?.is_demo ? <p className="mt-2 text-xs text-amber-800">{t(lang, "This version is an illustrative, fictitious amendment created to demonstrate version comparison. It is not an official Assemblée nationale text.")}</p> : null}
              </div>
              <p className="px-5 pt-3 text-xs text-slate-500">
                {t(lang, "Bill light = the worst light among its articles' latest analyses; an unanalysed article makes it yellow at best.")}
                {t(lang, "AI-generated results, published without a human approval step.")}
              </p>
              {selected && verdict.analysed < verdict.total && can.analyse(user.role) && (
                <div className="px-5 pb-3"><ScreenForm versionId={selected.id} dossierId={dossier.id} remaining={verdict.total - verdict.analysed} lang={lang} /></div>
              )}
              <ul data-tour="articles" className="divide-y divide-slate-100">
                {provisions.map((p) => (
                  <li key={p.id}>
                    <Link href={`/provisions/${p.id}`} className="grid gap-2 px-5 py-3 hover:bg-navy-50/40 md:grid-cols-[8rem_minmax(0,1fr)] md:items-start">
                      <span className="font-serif font-semibold text-navy-900">{p.label}</span>
                      <span className="text-sm leading-relaxed text-slate-600">{p.text}</span>
                      <span className="flex flex-wrap gap-1.5 md:col-start-2"><ClassificationBadge value={p.last_class} lang={lang} />
                        {!p.last_class && p.triage_score !== null && (
                          <span title={(JSON.parse(p.triage_signals ?? "[]") as string[]).join("; ") || t(lang, "No rights-related signal")}>
                            <Badge tone={p.triage_score >= FLAG_SCORE ? "gold" : "grey"}>{p.triage_score >= FLAG_SCORE ? `${t(lang, "Triage")} ${p.triage_score}` : t(lang, "Not flagged")}</Badge>
                          </span>
                        )}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <LegislativeSteps record={triByDoc.get(doc.uid) ?? null} lang={lang} />
              <EuProcedurePanel uid={doc.uid} dossierId={dossier.id} lang={lang} />
              <EuFramePanel rows={euRows} lang={lang} />
              <EuComparison uid={doc.uid} lang={lang} />
              {doc.memorandum && (
                <details className="border-t border-slate-100 px-5 py-3 text-sm">
                  <summary className="cursor-pointer font-medium text-navy-900">{t(lang, "Exposé des motifs")}</summary>
                  <div className="legal-text mt-3 max-h-[32rem] space-y-4 overflow-y-auto pr-2 text-[15px] leading-[1.75] text-slate-700">
                    {doc.memorandum.split(/\n+/).flatMap((block) => sentenceParagraphs(block.trim(), 3)).filter(Boolean).map((para, i) => <p key={i}>{para}</p>)}
                  </div>
                </details>
              )}
              {can.importTexts(user.role) && (
                <details className="border-t border-slate-100 px-5 py-3 text-sm">
                  <summary className="cursor-pointer font-medium text-navy-900">{t(lang, "Add a version (paste committee or amended text)")}</summary>
                  <div className="mt-3 max-w-2xl"><PasteForm documentId={doc.id} documentTitle={doc.title} lang={lang} /></div>
                </details>
              )}
            </Card>
          );
        })}
        {documents.length === 0 && <Badge>{t(lang, "No documents")}</Badge>}
      </div>
    </>
  );
}
