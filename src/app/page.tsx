import Link from "next/link";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { connection } from "next/server";
import { Card, CardHeader, Loading, PageHeader } from "@/components/ui";
import { dossierLights } from "@/lib/queries";
import { isPublicDemo } from "@/lib/mode";
import { SearchBox, SearchResults } from "@/components/search-results";
import { EuCheckPanel } from "@/components/eu-check-panel";
import { currentLang } from "@/lib/lang-server";

import { billLight, LIGHT_LABEL } from "@/lib/concepts";
import { LIGHT_ACCENT, LightLegendItems } from "@/components/legend";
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
  const loaded = await dossierLights();
  // The child-protection bill is shown first and the 2027 finance bill last; the rest keep their order.
  const rank = (b: { dossier_ref: string; short_title: string | null; title: string }) =>
    b.dossier_ref === "DLR5L17N53187" ? 0
    : b.dossier_ref === "DLR5L17N54629" || `${b.short_title ?? ""} ${b.title}`.includes("2027") ? 2
    : 1;
  const bills = [...loaded].sort((a, b) => rank(a) - rank(b));
  return (
    <section aria-label={t(lang, "Constitutional lights by bill")} className="mb-14 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-600">{t(lang, "Constitutional screening")}</p>
          <h2 className="font-serif text-2xl font-bold tracking-tight text-navy-900">{t(lang, "Constitutional lights by bill")}</h2>
          <div className="mt-2 w-full">
            <LightLegendItems lang={lang} />
          </div>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {bills.map((b) => {
          const v = billLight(b.classes);
          const remaining = v.total - v.analysed;
          return (
            <Card key={b.id} className="flex flex-col overflow-hidden">
              <div className={`h-1 w-full ${LIGHT_ACCENT[v.light]}`} aria-hidden />
              <div className="px-6 pb-4 pt-5">
                <Link href={`/dossiers/${b.id}`} className="block font-serif text-[18px] font-bold leading-snug tracking-tight text-navy-900 hover:underline">
                  {b.short_title || b.title}
                </Link>
                <p className="mt-2 text-sm font-bold text-navy-900">
                  <span className={`mr-1.5 inline-block h-2 w-2 rounded-full align-middle ${LIGHT_ACCENT[v.light]}`} aria-hidden />
                  {t(lang, LIGHT_LABEL[v.light])}
                </p>
                <label className="mt-2 block text-sm text-slate-700">
                  {t(lang, "Articles analysed:")} {v.analysed}/{v.total}
                  {remaining > 0 && <> · {remaining} {t(lang, "left to analyse")}</>}
                  <progress className="mt-1 block h-2 w-full accent-navy-800" value={v.analysed} max={v.total} />
                </label>
                <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400">{b.dossier_ref}</p>
              </div>
              <div className="flex-1 border-t border-slate-100/80 px-6 py-5">
                <Link href={`/dossiers/${b.id}`} className="text-sm font-medium text-navy-800 hover:underline">
                  {t(lang, "See all articles")} →
                </Link>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}


