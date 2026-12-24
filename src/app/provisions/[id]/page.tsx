import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { getAnalysis, getProvision, listAnalyses, type FindingRow } from "@/lib/queries";
import { Badge, Card, CardHeader, ClassificationBadge, Empty, List, Loading, RelationshipBadge, StatusBadge, VerificationBadge } from "@/components/ui";
import { AnalyseForm, ReviewForm } from "@/components/forms";
import { sentenceParagraphs } from "@/lib/text";
import { formatDateTime } from "@/lib/text";
import { can, currentUser } from "@/lib/session";
import { mistralConfigured } from "@/lib/analysis/mistral";
import type { SourcePack } from "@/lib/analysis/pack";

// Analyses can take minutes; Vercel's default function limit is shorter. Applies to the Server Actions on this page.
export const maxDuration = 300;

export default function ProvisionPage(props: PageProps<"/provisions/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Provision {...props} />
    </Suspense>
  );
}

async function Provision({ params, searchParams }: PageProps<"/provisions/[id]">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const p = await getProvision(Number(id));
  if (!p) notFound();
  const user = await currentUser();
  const all = await listAnalyses(p.id);
  const visible = can.seeDrafts(user.role) ? all : all.filter((a) => a.status === "approved" || a.status === "screened");
  const selectedId = Number(sp.analysis) || visible[0]?.id;
  const detail = selectedId && visible.some((a) => a.id === selectedId) ? await getAnalysis(selectedId) : null;
  const engine = mistralConfigured() ? "mistral" : "rule-based";

  return (
    <>
      <nav className="mb-3 text-xs text-slate-500">
        <Link href="/#dossiers" className="hover:underline">Dossiers</Link> / <Link href={`/dossiers/${p.dossier_id}?v=${p.version_id}`} className="hover:underline">{p.dossier_title || p.doc_title}</Link> / {p.label}
      </nav>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Left: original legislative text */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:pb-2">
          <div data-tour="article">
          <Card>
            <CardHeader title={<span className="font-serif text-[26px] leading-tight">{p.label}</span>} subtitle={<>{p.document_type} · {p.uid}</>} />
            <div className="px-5 py-4">
              <div className="mb-3 flex flex-wrap gap-1.5">
                <Badge tone="blue">V{p.version_number} · {p.version_label}</Badge>
                {p.is_demo ? <Badge tone="amber">Version de démonstration – non officielle</Badge> : <Badge tone="green">Source officielle</Badge>}
                {p.version_number < p.latest_version && <Badge tone="red">Une version plus récente existe</Badge>}
              </div>
              {p.heading && <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{p.heading}</p>}
              <div className="legal-text max-h-[45vh] overflow-y-auto text-[17px] text-slate-800">{p.text}</div>
              <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                Collecté le {formatDateTime(p.collected_at)}
                {p.version_source && <> · <a href={p.version_source} target="_blank" rel="noreferrer" className="text-navy-700 hover:underline">texte d'origine ↗</a></>}
              </p>
            </div>
          </Card>
          </div>
          {can.analyse(user.role) && (
            <Card>
              <CardHeader title={visible.length ? "Relancer une analyse" : "Analyser cet article"} subtitle={engine !== "rule-based" ? "Recherche → raisonnement par IA → vérification automatique des citations" : "Mode par règles : raisonnement par IA non configuré"} />
              <div className="p-5"><AnalyseForm provisionId={p.id} engine={engine} /></div>
            </Card>
          )}
          {visible.length > 1 && (
            <Card>
              <CardHeader title="Historique des analyses" />
              <ul className="divide-y divide-slate-100 text-sm">
                {visible.map((a) => (
                  <li key={a.id}>
                    <Link href={`/provisions/${p.id}?analysis=${a.id}`} className={`flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 ${a.id === selectedId ? "bg-navy-50" : "hover:bg-slate-50"}`}>
                      <span className="text-slate-700">n° {a.id} · {formatDateTime(a.created_at)} · {a.engine === "rule-based" ? "règles" : "IA"}</span>
                      <span className="flex gap-1.5"><ClassificationBadge value={a.overall_classification} /><StatusBadge value={a.status} /></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        {/* Right: analysis */}
        <div className="min-w-0 space-y-4">
          {!detail ? (
            <Card className="p-6">
              <Empty>
                {can.seeDrafts(user.role)
                  ? <>Aucune analyse pour l'instant. Lancez <strong>Analyse constitutionnelle</strong> pour identifier les dispositions constitutionnelles en cause, les décisions pertinentes du Conseil constitutionnel et les arguments de part et d'autre.</>
                  : <>Aucune analyse n'est encore disponible pour cet article.</>}
              </Empty>
            </Card>
          ) : (
            <AnalysisView detail={detail} canReview={can.review(user.role)} />
          )}
        </div>
      </div>
    </>
  );
}

function AnalysisView({ detail, canReview }: { detail: NonNullable<Awaited<ReturnType<typeof getAnalysis>>>; canReview: boolean }) {
  const { analysis: a, findings, reviews, runs } = detail;
  const usable = findings.filter((f) => f.verification_status !== "failed");
  const failed = findings.filter((f) => f.verification_status === "failed");
  return (
    <>
      <div data-tour="analysis"><Card>
        <div className="px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <ClassificationBadge value={a.overall_classification} />
            <StatusBadge value={a.status} />
          </div>
          <div className="reading-body mt-3 max-w-[740px] text-slate-800">{sentenceParagraphs(a.summary).map((para, i) => <p key={i}>{para}</p>)}</div>
          {a.limitations.filter((l) => l.startsWith("⚠")).map((w) => (
            <p key={w} role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{w}</p>
          ))}
          {a.overall_classification === "insufficient_information" && (
            <p className="mt-3 rounded-md bg-gold-100 px-3 py-2 text-sm text-gold-600">
              Information insuffisante : le texte et les sources fournis ne permettent pas de conclure sur ce point. Les éléments manquants sont listés dans « Limites et méthode » ci-dessous.
            </p>
          )}
          {a.legal_concepts.length > 0 && <p className="mt-3 text-xs text-slate-500">Notions juridiques : {a.legal_concepts.join(" · ")}</p>}
          <p className="mt-2 text-xs text-slate-400">Analyse n° {a.id} · {formatDateTime(a.created_at)} · demandée par {a.created_by_name}</p>
          <p className="mt-3 rounded-md bg-navy-50 px-3 py-2 text-xs text-navy-800">
            Classement de criblage, non une conclusion juridique. Seul le Conseil constitutionnel peut se prononcer sur la constitutionnalité (articles 61 et 61-1 de la Constitution).
          </p>
        </div>
      </Card></div>

      <div data-tour="findings">
      {usable.map((f, i) => <FindingCard key={f.id} f={f} index={i + 1} />)}
      {usable.length === 0 && <Card className="p-5"><Empty>Aucun constat vérifié. Voir les limites ci-dessous.</Empty></Card>}
      </div>

      {failed.length > 0 && (
        <Card>
          <CardHeader title={`${failed.length} constat(s) exclu(s) – échec de la vérification des citations`} subtitle="Conservés par transparence ; exclus des conclusions et des rapports" />
          <div className="space-y-3 p-5">{failed.map((f, i) => <FindingCard key={f.id} f={f} index={i + 1} compact />)}</div>
        </Card>
      )}

      <Card>
        <CardHeader title="Limites et méthode" />
        <div className="space-y-4 p-5 text-sm">
          <List items={a.limitations.filter((l) => !l.startsWith("⚠"))} empty="Aucune." />
          <details>
            <summary className="cursor-pointer font-medium text-navy-900">Trace de recherche – pourquoi ces sources ont été retenues</summary>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Candidats constitutionnels</p>
                <ul className="space-y-1 text-xs text-slate-600">
                  {a.retrieval.constitution.map((r) => <li key={r.id}><span className="font-medium text-navy-900">{r.label}</span> · score {r.score} · {r.reasons.join("; ")}</li>)}
                </ul>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Candidats jurisprudentiels</p>
                <ul className="space-y-1 text-xs text-slate-600">
                  {a.retrieval.decisions.map((d) => <li key={d.id}><span className="font-medium text-navy-900">{d.id}</span> · {d.law_title} · {d.reasons.join("; ")}</li>)}
                  {a.retrieval.decisions.length === 0 && <li>Aucun</li>}
                </ul>
              </div>
            </div>
          </details>
          {runs.length > 0 && (
            <p className="text-xs text-slate-500">Exécutions : {runs.map((r) => `${r.engine === "rule-based" ? r.engine : "IA"} – ${r.status}, ${Math.round(r.duration_ms / 1000)} s${r.input_tokens ? `, ${r.input_tokens}+${r.output_tokens} jetons` : ""}${r.error ? ` – ${r.error}` : ""}`).join(" · ")}</p>
          )}
        </div>
      </Card>

      {a.source_pack && <SourcePackCard pack={a.source_pack} hash={a.source_pack_hash} />}

    </>
  );
}

function SourcePackCard({ pack, hash }: { pack: SourcePack; hash: string | null }) {
  return (
    <Card>
      <CardHeader title="Ce que le moteur a lu"
        subtitle={<>L'ensemble des documents transmis au moteur pour cette analyse — rien d'autre n'a été envoyé{hash ? <> · sha256 <span className="font-mono">{hash.slice(0, 12)}</span></> : null}</>} />
      <div className="space-y-4 p-5 text-sm">
        <ul className="space-y-1 text-xs text-slate-600">
          <li>✓ Les références constitutionnelles doivent figurer parmi les {pack.references.length} fournies ci-dessous ; toute autre est exclue.</li>
          <li>✓ Les citations doivent figurer mot pour mot dans le texte fourni (pour les décisions, dans les passages fournis).</li>
          <li>✓ Toute source juridique citée dans le raisonnement (articles, décisions, lois, juridictions, traités, droit de l'UE) doit provenir de ces documents ; sinon le constat est exclu comme hallucination possible.</li>
          <li className="text-slate-500">Non vérifiable automatiquement : la justesse de l'interprétation elle-même.</li>
        </ul>
        <details>
          <summary className="cursor-pointer font-medium text-navy-900">Le texte : {pack.provision.label}{pack.memorandum ? " + exposé des motifs" : ""}</summary>
          <p className="legal-text mt-2 text-xs text-slate-700">{pack.provision.text}</p>
          {pack.memorandum && <p className="legal-text mt-2 max-h-60 overflow-y-auto border-t border-slate-100 pt-2 text-xs text-slate-500">{pack.memorandum}</p>}
        </details>
        <details>
          <summary className="cursor-pointer font-medium text-navy-900">{pack.references.length} dispositions constitutionnelles (texte intégral)</summary>
          <ul className="mt-2 space-y-2">
            {pack.references.map((r) => <li key={r.id} className="text-xs"><Link href={`/constitution#${r.id}`} className="font-medium text-navy-800 hover:underline">{r.label}</Link><p className="legal-text text-slate-600">{r.text}</p></li>)}
          </ul>
        </details>
        <details>
          <summary className="cursor-pointer font-medium text-navy-900">{pack.decisions.length} décisions du Conseil constitutionnel ({pack.decisions.reduce((n, d) => n + d.passages.length, 0)} passages)</summary>
          <ul className="mt-2 space-y-3">
            {pack.decisions.map((d) => (
              <li key={d.id} className="text-xs">
                <Link href={`/jurisprudence?d=${encodeURIComponent(d.id)}`} className="font-medium text-navy-800 hover:underline">Décision n° {d.id}</Link> <span className="text-slate-500">· {d.law_title}</span>
                {d.passages.map((p, i) => <p key={i} className="legal-text mt-1 border-l-2 border-slate-200 pl-2 text-slate-600">{p}</p>)}
              </li>
            ))}
            {pack.decisions.length === 0 && <li className="text-xs text-slate-500">Aucune</li>}
          </ul>
        </details>
      </div>
    </Card>
  );
}

function FindingCard({ f, index, compact }: { f: FindingRow; index: number; compact?: boolean }) {
  return (
    <Card className={compact ? "border-red-200 shadow-none" : ""}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-5 py-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gold-600">Constat {index} · {f.category}</p>
          <h3 className="font-serif text-lg text-navy-900">
            <Link href={`/constitution#${f.reference_id}`} className="hover:underline">{f.reference_label ?? f.reference_id}</Link>
          </h3>
          <p className="text-sm text-slate-600">{f.principle}</p>
        </div>
        <div className="flex flex-wrap gap-1.5"><ClassificationBadge value={f.classification} /><RelationshipBadge value={f.relationship} /><VerificationBadge value={f.verification_status} /></div>
      </div>
      <div className="space-y-4 px-5 py-4 text-sm">
        <div className="reading-body max-w-[740px] text-slate-800">{sentenceParagraphs(f.reasoning).map((para, i) => <p key={i}>{para}</p>)}</div>
        {!compact && (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-md bg-red-50/50 p-3"><p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-red-900/70">Arguments en faveur d'une contrariété</p><List items={f.arguments_conflict} /></div>
              <div className="rounded-md bg-emerald-50/60 p-3"><p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-900/70">Arguments en faveur de la compatibilité</p><List items={f.arguments_compatibility} /></div>
            </div>
            {f.missing_safeguards.length > 0 && <div><p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Garanties manquantes</p><List items={f.missing_safeguards} /></div>}
            {f.questions.length > 0 && <div><p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Questions pour l'examen parlementaire ou juridique</p><List items={f.questions} /></div>}
            {f.decisions.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Jurisprudence du Conseil constitutionnel</p>
                <div className="flex flex-wrap gap-2">{f.decisions.map((d) => <Link key={d} href={`/jurisprudence?d=${encodeURIComponent(d)}`} className="rounded-md border border-slate-200 px-2 py-1 text-xs text-navy-800 hover:border-navy-700/40">Décision n° {d}</Link>)}</div>
              </div>
            )}
          </>
        )}
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Preuves</p>
          <ul className="space-y-2">
            {f.evidence.map((e) => (
              <li key={e.id} className="rounded-md border border-slate-200 px-3 py-2">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                  {e.verified ? <span className="font-medium text-emerald-700">✓ mot pour mot dans la source</span> : <span className="font-medium text-red-700">✗ {e.note}</span>}
                  <span className="text-slate-500">{e.source_kind === "provision" ? "Disposition examinée" : e.source_kind === "decision" ? <Link className="hover:underline" href={`/jurisprudence?d=${encodeURIComponent(e.source_id)}`}>Décision n° {e.source_id}</Link> : <Link className="hover:underline" href={`/constitution#${e.source_id}`}>{e.source_id}</Link>}{e.location ? ` · ${e.location}` : ""}</span>
                </div>
                <blockquote className="font-serif text-[19px] italic leading-[1.6] text-slate-700">« {e.quotation} »</blockquote>
              </li>
            ))}
          </ul>
        </div>
        {f.verification_notes.length > 0 && <div className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">{f.verification_notes.join(" ")}</div>}
      </div>
    </Card>
  );
}
