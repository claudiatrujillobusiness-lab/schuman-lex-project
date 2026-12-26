import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { listReferences } from "@/lib/queries";
import { Card, Loading, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/text";
import { DecisionsView } from "@/components/decisions-view";

export const metadata = { title: "Référence constitutionnelle" };

export default function ReferencePage(props: PageProps<"/constitution">) {
  return (
    <Suspense fallback={<Loading />}>
      <Reference {...props} />
    </Suspense>
  );
}

const tab = (active: boolean) =>
  `rounded-md px-3 py-1.5 ${active ? "bg-navy-50 font-medium text-navy-900" : "text-slate-600 hover:bg-navy-50"}`;

async function Reference({ searchParams }: PageProps<"/constitution">) {
  await connection();
  const sp = await searchParams;
  const view = sp.view === "decisions" ? "decisions" : "texts";
  return (
    <>
      <PageHeader eyebrow="Référence constitutionnelle" title="Constitution et jurisprudence">
        Les textes du blocc de constitutionalité, chaque article étant enregistré avec sa source, sa date de collecte et son empreinte, ainsi que les décisions du Conseil constitutionnel.
      </PageHeader>
      <nav className="mb-6 flex gap-2 text-sm" aria-label="Vues de référence">
        <Link href="/constitution" className={tab(view === "texts")}>Textes constitutionnels</Link>
        <Link href="/constitution?view=decisions" className={tab(view === "decisions")}>Décisions du Conseil</Link>
      </nav>
      {view === "decisions"
        ? <DecisionsView d={typeof sp.d === "string" ? sp.d : undefined} basePath="/constitution?view=decisions" />
        : <Library />}
    </>
  );
}

async function Library() {
  await connection();
  const refs = await listReferences();
  const instruments = [...new Map(refs.map((r) => [r.instrument_id, r])).values()];
  return (
    <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <nav className="space-y-1 text-sm lg:sticky lg:top-20 lg:self-start">
        {instruments.map((i) => (
          <a key={i.instrument_id} href={`#inst-${i.instrument_id}`} className="block rounded-md px-3 py-2 text-navy-900 hover:bg-navy-50">
            {i.instrument_short}<span className="block text-xs text-slate-500">{refs.filter((r) => r.instrument_id === i.instrument_id).length} dispositions</span>
          </a>
        ))}
      </nav>
      <div className="space-y-8">
        {instruments.map((inst) => {
          let lastSection: string | null = null;
          return (
            <section key={inst.instrument_id} id={`inst-${inst.instrument_id}`} className="scroll-mt-20">
              <h2 className="font-serif text-xl font-bold text-navy-900">{inst.instrument}</h2>
              <p className="mb-3 text-xs text-slate-500">
                {inst.version_note ? `Texte ${inst.version_note} · ` : ""}consulté le {formatDate(inst.retrieved_at)} · <a href={inst.url} target="_blank" rel="noreferrer" className="text-navy-700 hover:underline">source ↗</a>
              </p>
              <Card className="divide-y divide-slate-100">
                {refs.filter((r) => r.instrument_id === inst.instrument_id).map((r) => {
                  const showSection = r.section && r.section !== lastSection;
                  lastSection = r.section;
                  return (
                    <div key={r.id}>
                      {showSection && <p className="bg-slate-50 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{r.section}</p>}
                      <article id={r.id} className="scroll-mt-24 px-5 py-4 target:bg-gold-100/60">
                        <h3 className="mb-1 font-serif font-semibold text-navy-900">{r.article}</h3>
                        <p className="legal-text text-sm text-slate-800">{r.text}</p>
                      </article>
                    </div>
                  );
                })}
              </Card>
            </section>
          );
        })}
      </div>
    </div>
  );
}
