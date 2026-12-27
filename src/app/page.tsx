import Link from "next/link";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { connection } from "next/server";
import { reviewQueue } from "@/lib/queries";
import { Card, CardHeader, ClassificationBadge, Empty, LightBadge, Loading, PageHeader } from "@/components/ui";
import { dossierLights } from "@/lib/queries";
import { isPublicDemo } from "@/lib/mode";
import { SearchBox, SearchResults } from "@/components/search-results";
import { EuCheckPanel } from "@/components/eu-check-panel";
import { currentLang } from "@/lib/lang-server";

import { billLight, type Light } from "@/lib/concepts";
import { t, type Lang } from "@/lib/lang";

/** Thin accent bar on top of each law box, matching its traffic light. */
const LIGHT_ACCENT: Record<Light, string> = { green: "bg-emerald-600", yellow: "bg-gold-500", red: "bg-red-600", grey: "bg-slate-300" };

/** Short topic line for an article, taken from the first sentence of its analysis summary. */
function articleTopic(summary: string | null | undefined): string {
  if (!summary) return "";
  const first = summary.split(/(?<=[.!?…])\s+(?=[A-ZÀ-Þ«"])/)[0] ?? summary;
  return first.length > 110 ? `${first.slice(0, 107).trimEnd()}…` : first;
}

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
      <Card className="mb-12 bg-[#FFDFB4]! p-6">
        <p className="mb-3 text-xs font-medium uppercase tracking-wide text-slate-500">{t(lang, "Analyses you can request")}</p>
        <ul className="space-y-3.5 text-sm">
          <li><Link href="/demo" className="text-navy-700 hover:underline">{t(lang, "Demonstration: Loi n° 2026-813")}</Link> <span className="text-slate-500">{t(lang, "· a worked example with a fictitious amendment")}</span></li>
        </ul>
        {!isPublicDemo() && <p className="mt-3 text-sm"><Link href="/admin" className="text-navy-700 hover:underline">{t(lang, "Administration")}</Link></p>}
      </Card>
      </>
      } />
      <Suspense fallback={<Loading />}>
        <DashboardLights lang={lang} />
      </Suspense>
      <section id="eu" className="mb-14 scroll-mt-20 space-y-4">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-600">{t(lang, "European connection")}</p>
        <h2 className="font-serif text-2xl font-bold tracking-tight text-navy-900">{t(lang, "EU procedure check")}</h2>
        <p className="text-sm text-slate-600">{t(lang, "Status of EU legislation from the European Parliament API, checked on request. Covers procedures from August 2024 to November 2026. The legal text comes from EUR-Lex.")}</p>
        <Suspense fallback={<Loading />}>
          <DashboardEu searchParams={searchParams} />
        </Suspense>
      </section>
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
  const bills = [...loaded].sort((a, b) => rank(a.dossier_ref) - rank(b.dossier_ref)).slice(0, 8);
  const shown = queue.filter((q) => q.status === "approved" || q.status === "screened");
  return (
    <section aria-label={t(lang, "Constitutional lights by bill")} className="mb-14 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-600">{t(lang, "Constitutional screening")}</p>
          <h2 className="font-serif text-2xl font-bold tracking-tight text-navy-900">{t(lang, "Constitutional lights by bill")}</h2>
          <p className="mt-1 max-w-xl text-sm text-slate-600">{t(lang, "Each light shows the most serious result among the AI-generated analyses of the bill's articles. An unanalysed article limits the light to yellow, and insufficient information marks the light grey.")}</p>
        </div>
      </div>
      <div className="xl:flex xl:gap-8">
        <div className="min-w-0 flex-1">
      <div className="grid gap-6 lg:grid-cols-2">
        {bills.map((b) => {
          const v = billLight(b.classes);
          const articles = shown.filter((q) => q.dossier_id === b.id);
          return (
            <Card key={b.id} className="flex flex-col overflow-hidden">
              <div className={`h-1 w-full ${LIGHT_ACCENT[v.light]}`} aria-hidden />
              <div className="flex items-start justify-between gap-4 px-6 pb-4 pt-5">
                <div className="min-w-0">
                  <Link href={`/dossiers/${b.id}`} className="block font-serif text-[18px] font-bold leading-snug tracking-tight text-navy-900 hover:underline">
                    {b.short_title || b.title}
                  </Link>
                  <p className="mt-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400">{b.dossier_ref}</p>
                </div>
                <span className="shrink-0 pt-0.5"><LightBadge light={v.light} lang={lang} detail={`${v.analysed}/${v.total} ${t(lang, "articles analysed")}`} /></span>
              </div>
              <div className="flex-1 border-t border-slate-100/80 px-6 py-5">
                {articles.length > 0 ? (
                  <ul className="space-y-3.5 text-sm">
                    {articles.slice(0, 4).map((q) => {
                      const topic = articleTopic(q.analysis_summary);
                      return (
                        <li key={q.id} className="flex items-start justify-between gap-2">
                          <Link href={`/provisions/${q.provision_id}?analysis=${q.id}`} className="group min-w-0 flex-1">
                            <span className="block text-navy-800 group-hover:underline">{q.label}</span>
                            {topic && <span className="mt-1 block text-[13px] font-normal leading-snug text-slate-500">{topic}</span>}
                          </Link>
                          <span className="shrink-0 pt-0.5"><ClassificationBadge value={q.overall_classification} lang={lang} /></span>
                        </li>
                      );
                    })}
                    {articles.length > 4 && (
                      <li>
                        <Link href={`/dossiers/${b.id}`} className="text-xs font-medium text-navy-700 hover:underline">
                          + {articles.length - 4} {t(lang, "more")}
                        </Link>
                      </li>
                    )}
                  </ul>
                ) : (
                  <Empty>{t(lang, "No published analysis yet for this text.")}</Empty>
                )}
              </div>
              <div className="border-t border-slate-100/80 px-6 py-3.5">
                <Link href={`/dossiers/${b.id}`} className="text-xs font-medium text-navy-800 hover:underline">
                  {t(lang, "Open the full dossier")} →
                </Link>
              </div>
            </Card>
          );
        })}
      </div>
        </div>
        <aside className="mt-6 w-full shrink-0 xl:mt-0 xl:w-64" aria-label={t(lang, "How to read the lights")}>
          {/* Floating legend: pinned 80px below the top bars (xl:top-20 = 80px) while the boxes scroll. */}
          <div className="xl:sticky xl:top-20">
            <LightLegend lang={lang} />
          </div>
        </aside>
      </div>
      <p className="text-sm">
        <Link href="/search#lois" className="font-medium text-navy-800 hover:underline">
          {t(lang, "See all analysed texts")} →
        </Link>
      </p>
    </section>
  );
}

/** Compact legend explaining how each bill's traffic light is computed. */
function LightLegend({ lang }: { lang: Lang }) {
  const items: { dot: string; title: string; text: string }[] = [
    {
      dot: LIGHT_ACCENT.green,
      title: t(lang, "Green — compatible"),
      text: t(lang, "Every analysed article is compatible with the Constitution on the evidence reviewed."),
    },
    {
      dot: LIGHT_ACCENT.yellow,
      title: t(lang, "Yellow — vigilance"),
      text: t(lang, "At least one potential concern; or all compatible but some articles remain unanalysed."),
    },
    {
      dot: LIGHT_ACCENT.red,
      title: t(lang, "Red — alert"),
      text: t(lang, "At least one significant constitutional concern was identified."),
    },
    {
      dot: LIGHT_ACCENT.grey,
      title: t(lang, "Grey — not determined"),
      text: t(lang, "Insufficient information to rule on at least one analysed article, or no article analysed yet."),
    },
  ];
  return (
    <Card className="w-full">
      <div className="px-5 py-4">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold-600">{t(lang, "How to read the lights")}</p>
        <ul className="mt-2.5 space-y-2.5">
          {items.map((it) => (
            <li key={it.title} className="flex items-start gap-2 text-xs leading-snug">
              <span aria-hidden className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${it.dot}`} />
              <span className="text-slate-600">
                <strong className="font-semibold text-navy-900">{it.title}</strong>{" — "}{it.text}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
