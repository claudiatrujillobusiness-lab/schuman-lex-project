import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { buildReport } from "@/lib/report";
import { CLASSIFICATIONS, SEVERITY, type Classification } from "@/lib/concepts";
import { ClassificationBadge, Loading, StatusBadge } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { formatDate, formatDateTime } from "@/lib/text";
import { can, currentUser } from "@/lib/session";
import { db } from "@/lib/db";

export default function ReportPage(props: PageProps<"/reports/[id]">) {
  return <Suspense fallback={<Loading />}><Report {...props} /></Suspense>;
}

const H = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <h2 className="mb-3 mt-10 border-b border-navy-900/15 pb-1 font-serif text-xl font-bold text-navy-900">{n}. {children}</h2>
);

async function Report({ params }: PageProps<"/reports/[id]">) {
  await connection();
  const { id } = await params;
  const user = await currentUser();
  const approvedOnly = !can.seeDrafts(user.role);
  const r = await buildReport(Number(id), { approvedOnly });
  if (!r) notFound();
  const analysed = r.items.filter((i) => i.detail);
  const findings = analysed.flatMap((i) => i.detail!.findings.filter((f) => f.verification_status !== "failed").map((f) => ({ ...f, item: i })));
  const concerns = findings.filter((f) => f.classification === "potential_concern" || f.classification === "significant_concern")
    .sort((a, b) => SEVERITY[b.classification as Classification] - SEVERITY[a.classification as Classification]);
  const refIds = [...new Set(findings.map((f) => f.reference_id))];
  const decIds = [...new Set(findings.flatMap((f) => f.decisions))];
  const conn = await db();
  const decisions = (await Promise.all(decIds.map((d) => conn.get<{ id: string; title: string; law_title: string; outcome: string; url: string; retrieved_at: string }>("SELECT id, title, law_title, outcome, url, retrieved_at FROM court_decisions WHERE id = ?", d)))).filter((x): x is NonNullable<typeof x> => !!x);
  const refs = (await Promise.all(refIds.map((x) => conn.get<{ id: string; label: string; text: string; url: string; retrieved_at: string }>("SELECT id, label, text, url, retrieved_at FROM constitutional_references WHERE id = ?", x)))).filter((x): x is NonNullable<typeof x> => !!x);
  const drafts = analysed.filter((i) => i.detail!.analysis.status === "screened").length;
  const counts = Object.keys(CLASSIFICATIONS).map((k) => [k, analysed.filter((i) => i.detail!.analysis.overall_classification === k).length] as const);

  return (
    <article className="mx-auto max-w-4xl rounded-lg border border-slate-200 bg-white px-6 py-8 sm:px-12 print:border-0 print:px-0">
      <div className="no-print mb-6 flex flex-wrap justify-between gap-2">
        <Link href={`/dossiers/${r.dossier.id}`} className="text-sm text-navy-700 hover:underline">← Retour au dossier</Link>
        <div className="flex gap-2"><a href={`/api/reports/${r.dossier.id}/csv`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-navy-900 hover:bg-navy-50">Télécharger le CSV</a><PrintButton /></div>
      </div>

      <header className="border-b-2 border-gold-500 pb-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-600">Schuman Lex · Note de recherche constitutionnelle</p>
        <h1 className="mt-2 font-serif text-3xl font-bold leading-tight text-navy-900 first-letter:uppercase">{r.dossier.title}</h1>
        <p className="mt-2 text-sm text-slate-600">Dossier {r.dossier.dossier_ref} · généré le {formatDateTime(new Date().toISOString())} pour {user.display_name}</p>
        {drafts > 0 && <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900"><strong>Résultats générés par IA :</strong> {drafts} article(s) sur {analysed.length} analysé(s) sont publiés sans approbation humaine.</p>}
        <p className="mt-3 text-xs text-slate-500">Outil d'aide à l'examen parlementaire. Il distingue les textes et décisions cités (vérifiés mot pour mot dans les sources officielles) des interprétations produites par le moteur d'analyse. Ce n'est ni un avis juridique ni une prévision de décision du Conseil constitutionnel.</p>
      </header>

      <H n={1}>Synthèse</H>
      <p className="text-sm text-slate-700">{analysed.length} article(s) sur {r.items.length} analysé(s). {concerns.length} problème(s) potentiel(s) ou important(s) relevé(s) sur {refIds.length} disposition(s) constitutionnelle(s).</p>
      <div className="mt-3 flex flex-wrap gap-2">{counts.filter(([, n]) => n > 0).map(([k, n]) => <span key={k} className="flex items-center gap-1 text-sm"><ClassificationBadge value={k} /> × {n}</span>)}</div>

      <H n={2}>Texte législatif examiné</H>
      {r.documents.map((d) => {
        const v = r.items.find((i) => i.doc.id === d.id)?.version;
        return <p key={d.id} className="text-sm text-slate-700">{d.document_type}{d.number ? ` n° ${d.number}` : ""} ({d.uid}) – version V{v?.version_number} « {v?.label} », collecté le {formatDate(v?.collected_at)}{v?.is_demo ? " – illustrative demo version, not official" : ""}.</p>;
      })}

      <H n={3}>Cadre constitutionnel mobilisé</H>
      {refs.length ? <ul className="space-y-2 text-sm">{refs.map((x) => <li key={x.id}><span className="font-semibold text-navy-900">{x.label}</span> – <span className="font-serif text-slate-700">{x.text.length > 320 ? `${x.text.slice(0, 320)}…` : x.text}</span></li>)}</ul> : <p className="text-sm text-slate-500">Aucune disposition identifiée.</p>}

      <H n={4}>Évaluation article par article</H>
      <div className="space-y-6">
        {r.items.map(({ provision, detail }) => (
          <section key={provision.id} className="break-inside-avoid">
            <h3 className="font-serif text-lg text-navy-900">{provision.label}</h3>
            <p className="legal-text mt-1 border-l-2 border-slate-200 pl-3 text-sm text-slate-700">{provision.text}</p>
            {!detail ? <p className="mt-2 text-sm italic text-slate-500">Non analysé{approvedOnly ? " / aucune analyse validée" : ""}.</p> : (
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex flex-wrap gap-1.5"><ClassificationBadge value={detail.analysis.overall_classification} /><StatusBadge value={detail.analysis.status} /><span className="text-xs text-slate-500">Analyse n° {detail.analysis.id} · {detail.analysis.engine === "rule-based" ? detail.analysis.engine : "AI"}</span></div>
                <p className="text-slate-800">{detail.analysis.summary}</p>
                {detail.findings.filter((f) => f.verification_status !== "failed").map((f) => (
                  <div key={f.id} className="rounded border border-slate-200 p-3">
                    <p className="font-medium text-navy-900">{f.reference_label} – {CLASSIFICATIONS[f.classification as Classification]?.label}</p>
                    <p className="mt-1 text-slate-700">{f.reasoning}</p>
                    {f.arguments_compatibility.length > 0 && <p className="mt-1 text-slate-600"><span className="font-medium">Contre-arguments : </span>{f.arguments_compatibility.join(" ")}</p>}
                    {f.missing_safeguards.length > 0 && <p className="mt-1 text-slate-600"><span className="font-medium">Informations et garanties manquantes : </span>{f.missing_safeguards.join(" ")}</p>}
                    {f.evidence.filter((e) => e.verified).map((e) => <p key={e.id} className="mt-1 font-serif text-[13px] italic text-slate-600">« {e.quotation} » <span className="not-italic text-slate-400">({e.source_kind === "provision" ? provision.label : e.source_id})</span></p>)}
                  </div>
                ))}
                {detail.reviews[0] && <p className="text-xs text-slate-600"><span className="font-medium">Relecteur :</span> {detail.reviews[0].display_name}, {formatDateTime(detail.reviews[0].reviewed_at)}{detail.reviews[0].comments ? ` – “${detail.reviews[0].comments}”` : ""}</p>}
              </div>
            )}
          </section>
        ))}
      </div>

      <H n={5}>Jurisprudence pertinente du Conseil constitutionnel</H>
      {decisions.length ? <ul className="space-y-1 text-sm">{decisions.map((d) => <li key={d.id}><span className="font-medium">{d.title}</span> – {d.law_title} ({d.outcome})</li>)}</ul> : <p className="text-sm text-slate-500">Aucune citée.</p>}

      <H n={6}>Problèmes constitutionnels potentiels</H>
      {concerns.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{concerns.map((f) => <li key={f.id}><span className="font-medium">{f.item.provision.label}</span> × {f.reference_label}: {f.principle} ({CLASSIFICATIONS[f.classification as Classification].label.toLowerCase()})</li>)}</ul> : <p className="text-sm text-slate-500">Aucun relevé dans les analyses incluses.</p>}

      <H n={7}>Questions relevant de l'examen parlementaire ou juridique</H>
      {findings.some((f) => f.questions.length) ? <ul className="list-disc space-y-1 pl-5 text-sm">{[...new Set(findings.flatMap((f) => f.questions))].map((q) => <li key={q}>{q}</li>)}</ul> : <p className="text-sm text-slate-500">—</p>}

      <H n={8}>Sources et vérification</H>
      <ul className="space-y-1 text-xs text-slate-600">
        {refs.map((x) => <li key={x.id}>{x.label} – <a href={x.url} className="underline">{x.url}</a> (consulté le {formatDate(x.retrieved_at)})</li>)}
        {decisions.map((d) => <li key={d.id}>{d.title} – <a href={d.url} className="underline">{d.url}</a> (consulté le {formatDate(d.retrieved_at)})</li>)}
        {r.documents.map((d) => d.url && <li key={d.id}>{d.title} – <a href={d.url} className="underline">{d.url}</a></li>)}
      </ul>
      <p className="mt-3 text-xs text-slate-500">Chaque citation reproduite ci-dessus a été vérifiée caractère pour caractère par rapport au texte officiel enregistré au moment de l'analyse. Les constats qui ne passent pas cette vérification sont exclus.</p>
    </article>
  );
}
