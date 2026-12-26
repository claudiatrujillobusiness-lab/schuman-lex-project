import Link from "next/link";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { connection } from "next/server";
import { reviewQueue } from "@/lib/queries";
import { Card, CardHeader, ClassificationBadge, LightBadge, Loading, PageHeader } from "@/components/ui";
import { dossierLights } from "@/lib/queries";
import { isPublicDemo } from "@/lib/mode";
import { LawsList, SearchBox, SearchResults } from "@/components/search-results";
import { EuCheckPanel } from "@/components/eu-check-panel";
import { currentLang } from "@/lib/lang-server";

/** Progress-bar fill colour, matching the badge palette for each traffic light. */
const BAR_FILL: Record<string, string> = {
  green: "bg-emerald-500",
  yellow: "bg-amber-400",
  red: "bg-red-500",
  grey: "bg-slate-300",
};
import { billLight } from "@/lib/concepts";
import { t, type Lang } from "@/lib/lang";

/** Dashboard: the search, the laws, the constitutionality overview, the EU check and the activity. */
export default function Dashboard(props: PageProps<"/">) {
  return (
    <Suspense fallback={<Loading />}>
      <DashboardMain searchParams={props.searchParams} />
    </Suspense>
  );
}

async function DashboardMain({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  await connection();
  const lang = await currentLang();
  return (
    <>
      <PageHeader eyebrow="Assemblée nationale open data · 17e législature" title={t(lang, "Parliamentary constitutional intelligence")}>
        {t(lang, "Screen bills and amendments against the French constitutional framework, with every finding linked to an exact, verified source.")}
      </PageHeader>
      <DashboardSearch searchParams={searchParams} lang={lang} between={
      <>
      <Card className="mb-6 bg-[#FFDFB4]! p-5">
        <p className="mb-3 text-xs font-medium uppercase tracking-wide text-slate-500">{t(lang, "Analyses you can request")}</p>
        <ul className="space-y-2 text-sm">
          <li><Link href="/demo" className="text-navy-700 hover:underline">{t(lang, "Demonstration: Loi n° 2026-813")}</Link> <span className="text-slate-500">{t(lang, "· a worked example with a fictitious amendment")}</span></li>
        </ul>
        {!isPublicDemo() && <p className="mt-3 text-sm"><Link href="/admin" className="text-navy-700 hover:underline">{t(lang, "Administration")}</Link></p>}
      </Card>
      </>
      } />
      <Suspense fallback={<Loading />}>
        <DashboardLights lang={lang} />
      </Suspense>
      <section id="eu" className="mb-6 scroll-mt-20 space-y-4">
        <h2 className="font-serif text-xl text-navy-900">{t(lang, "EU procedure check")}</h2>
        <p className="text-sm text-slate-600">{t(lang, "Status of EU legislation from the European Parliament API, checked on request. Covers procedures from August 2024 to November 2026. The legal text comes from EUR-Lex.")}</p>
        <Suspense fallback={<Loading />}>
          <DashboardEu searchParams={searchParams} />
        </Suspense>
      </section>
      <Suspense fallback={<Loading />}>
        <LawsList lang={lang} />
      </Suspense>
    </>
  );
}




async function DashboardEu({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const raw = typeof sp.ref === "string" ? sp.ref : "";
  const error = typeof sp.error === "string" ? sp.error : "";
  return <EuCheckPanel raw={raw} error={error} />;
}

/** The dashboard search: the same box and results as the Search page. */
async function DashboardSearch({ searchParams, lang, between }: { searchParams: PageProps<"/">["searchParams"]; lang: Lang; between?: ReactNode }) {
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 200);
  return (
    <div className="mb-6">
      <SearchBox q={q} action="/" lang={lang} />
      {between}
      <SearchResults q={q} action="/" lang={lang} />
    </div>
  );
}


/** Each tracked bill's traffic light, and the analyses behind it. */
async function DashboardLights({ lang }: { lang: Lang }) {
  await connection();
  const [loaded, queue] = await Promise.all([dossierLights(), reviewQueue()]);
  // The child-protection bill is shown first and the 2027 finance bill last; the rest keep their order.
  const rank = (ref: string) => (ref === "DLR5L17N53187" ? 0 : ref === "DLR5L17N54629" ? 2 : 1);
  const bills = [...loaded].sort((a, b) => rank(a.dossier_ref) - rank(b.dossier_ref));
  const shown = queue.filter((q) => q.status === "approved" || q.status === "screened");
  return (
    <section aria-label={t(lang, "Constitutional lights by bill")} className="mb-6 space-y-3">
      <h2 className="font-serif text-xl text-navy-900">{t(lang, "Constitutional lights by bill")}</h2>
      <p className="text-sm text-slate-600">{t(lang, "Each light shows the most serious result among the AI-generated analyses of the bill's articles. An unanalysed article limits the light to yellow.")}</p>
      <Card>
        <ul className="divide-y divide-slate-100">
          {bills.map((b) => {
            const v = billLight(b.classes);
            const articles = shown.filter((q) => q.dossier_id === b.id);
            return (
              <li key={b.id} className="px-5 py-3">
                <Link href={`/dossiers/${b.id}`} className="flex items-center justify-between gap-4 hover:underline">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-navy-900">{b.short_title || b.title}</span>
                    <span className="text-xs text-slate-500">{b.dossier_ref}</span>
                  </span>
                  <span className="shrink-0"><LightBadge light={v.light} lang={lang} detail={`${v.analysed}/${v.total} ${t(lang, "articles analysed")}`} /></span>
                </Link>
                <div className="mt-2 flex items-center gap-2" title={`${v.analysed}/${v.total} ${t(lang, "articles analysed")}`}>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full transition-all ${BAR_FILL[v.light]}`}
                      style={{ width: `${v.total > 0 ? Math.round((v.analysed / v.total) * 100) : 0}%` }} />
                  </div>
                  <span className="w-10 shrink-0 text-right text-[11px] tabular-nums text-slate-500">
                    {v.total > 0 ? Math.round((v.analysed / v.total) * 100) : 0}%
                  </span>
                </div>
                {articles.length > 0 && (
                  <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-medium text-navy-800 hover:underline">Voir les {articles.length} article(s) analysé(s)</summary>
                  <ul className="mt-2 space-y-1.5 border-l-2 border-slate-200 pl-3 text-sm">
                    {articles.slice(0, 8).map((q) => (
                      <li key={q.id} className="flex flex-wrap items-center gap-2">
                        <Link href={`/provisions/${q.provision_id}?analysis=${q.id}`} className="text-navy-800 hover:underline">{q.label}</Link>
                        <ClassificationBadge value={q.overall_classification} lang={lang} />
                      </li>
                    ))}
                    {articles.length > 8 && <li className="text-xs text-slate-500">{t(lang, "and")} {articles.length - 8} {t(lang, "more")}</li>}
                  </ul>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
