import Link from "next/link";
import demo from "../../../data/demo/loi-2026-813.json";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";

export const metadata = { title: "Démonstration : loi n° 2026-813" };

type Src = keyof typeof demo.sources;

function Quote({ text, source, location }: { text: string; source: Src; location?: string }) {
  const s = demo.sources[source];
  return (
    <blockquote className="mt-2 border-l-2 border-gold-500/70 pl-3 font-serif text-[19px] italic leading-[1.6] text-slate-700">
      « {text} »
      <footer className="mt-1 font-sans not-italic text-[12.5px] text-slate-500">
        <a href={s.url} target="_blank" rel="noreferrer" className="text-navy-800 hover:underline">{s.label}</a>
        {location ? ` · ${location}` : ""}
      </footer>
    </blockquote>
  );
}

export default function DemoPage() {
  return (
    <>
      <PageHeader eyebrow="Démonstration" title={demo.shortTitle}>
        À quoi ressemblerait l'examen constitutionnel de l'Assemblée nationale sur cette plateforme, avec la loi du 24 août 2026.
      </PageHeader>

      <div className="mb-6 rounded-md border border-gold-500/50 bg-gold-100 px-4 py-3 text-sm text-navy-900">
        <strong>{demo.status}</strong> Chaque citation de cette page a été vérifiée mot pour mot par rapport aux textes sources enregistrés.
        Les parties 2 et 3 suivent le raisonnement du Conseil constitutionnel lui-même. Rien ici n'est un avis juridique.
        <Link href="/#dossiers" className="ml-2 font-medium text-navy-800 underline-offset-2 hover:underline">Ouvrir les dossiers →</Link>
      </div>

      <div className="reading space-y-12">
        <Card>
          <CardHeader title={demo.aim.heading} subtitle="Étape 1 · Analyse du texte adopté (texte adopté n° 339)" />
          <div className="space-y-4 reading-body px-5 py-4 text-slate-800">
            <p className="leading-relaxed">{demo.aim.summary}</p>
            <ul className="space-y-4">
              {demo.aim.points.map((p, i) => (
                <li key={i}>
                  <p>{p.what}</p>
                  <Quote text={p.quote} source={p.source as Src} />
                </li>
              ))}
            </ul>
            <div>
              <p>{demo.aim.legislatorsAim.what}</p>
              <Quote text={demo.aim.legislatorsAim.quote} source={demo.aim.legislatorsAim.source as Src} location={demo.aim.legislatorsAim.location} />
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title={demo.conflicts.heading} subtitle="Étape 2 · Principes constitutionnels mobilisés par l'article 1er" />
          <div className="space-y-4 reading-body px-5 py-4 text-slate-800">
            <p>{demo.conflicts.intro}</p>
            {demo.conflicts.items.map((c, i) => (
              <div key={i} className="rounded-md border border-slate-200 p-4">
                <p className="font-serif text-base text-navy-900">{c.principle}</p>
                <p className="mt-1">{c.engaged}</p>
                <Quote text={c.quote} source={c.source as Src} location={c.location} />
              </div>
            ))}
            <p className="text-slate-600">{demo.conflicts.notExamined}</p>
          </div>
        </Card>

        <Card className="border-red-200">
          <CardHeader title={demo.warning.heading} subtitle="Étape 3 · La décision du Conseil et ses motifs" />
          <div className="space-y-4 reading-body px-5 py-4 text-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="red">Article 1er : contraire à la Constitution</Badge>
              <Badge tone="grey">Décision n° 2026-911 DC du 14 août 2026</Badge>
            </div>
            <p>{demo.warning.verdict.text}</p>
            <Quote text={demo.warning.verdict.quote} source={demo.warning.verdict.source as Src} location={demo.warning.verdict.location} />
            <ul className="space-y-3">
              {demo.warning.reasons.map((r, i) => (
                <li key={i}>
                  <p>{r.text}</p>
                  <Quote text={r.quote} source={r.source as Src} location={r.location} />
                </li>
              ))}
            </ul>
            <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">{demo.warning.limits}</p>
          </div>
        </Card>

        <Card>
          <CardHeader title={demo.euParallels.heading} subtitle="Étape 4 · Comparaison avec les textes de l'UE" />
          <div className="space-y-4 reading-body px-5 py-4 text-slate-800">
            <p>{demo.euParallels.intro}</p>
            <p className="rounded-md bg-navy-50 px-3 py-2 text-xs text-navy-800">
              <strong>Méthode :</strong> pour trouver les textes européens qui traitent du même sujet que la loi française, une recherche par mots-clés a été effectuée dans le suivi législatif de l&apos;Union européenne, à partir du contenu de la loi (par exemple « minors » et « age verification »). Le rapprochement est donc fondé sur des mots-clés et n&apos;est pas une conclusion juridique.
            </p>
            {demo.euParallels.items.map((e, i) => (
              <div key={i} className="rounded-md border border-slate-200 p-4">
                <p className="font-serif text-base text-navy-900">{e.instrument}</p>
                <p className="mt-1 text-xs font-medium uppercase tracking-wide text-gold-600">{e.status}</p>
                <p className="mt-2">{e.content}</p>
                <Quote text={e.quote} source={e.source as Src} location={e.location} />
                <p className="mt-3 rounded bg-navy-50 px-3 py-2 text-navy-900">Comparaison avec le droit français : {e.comparison}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Avant toute utilisation" subtitle="Points restant à vérifier" />
          <ul className="list-disc space-y-1 px-9 py-4 text-sm text-slate-700">
            {demo.reviewNotes.map((n) => <li key={n}>{n}</li>)}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Sources" subtitle="Consultées le 22 novembre 2026" />
          <ul className="space-y-1 px-5 py-4 text-sm">
            {Object.values(demo.sources).map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer" className="text-navy-800 hover:underline">{s.label}</a>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
