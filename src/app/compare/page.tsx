import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { listProvisions, listVersions } from "@/lib/queries";
import { wordDiff } from "@/lib/diff";
import { Badge, Card, CardHeader, ClassificationBadge, Empty, Loading, PageHeader, StatusBadge } from "@/components/ui";

export const metadata = { title: "Comparaison des versions" };

export default function ComparePage({ searchParams }: PageProps<"/compare">) {
  return (
    <>
      <PageHeader eyebrow="Évolution législative" title="Comparaison des versions">
        Comparez les versions successives d'un texte article par article, et repérez les analyses qui doivent peut-être être relancées.
      </PageHeader>
      <Suspense fallback={<Loading />}><Content searchParams={searchParams} /></Suspense>
    </>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/compare">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const docs = await (await db()).all<{ id: number; title: string; number: string | null; n: number }>(`SELECT d.id, d.title, d.number, COUNT(v.id) AS n FROM legal_documents d JOIN document_versions v ON v.document_id = d.id GROUP BY d.id HAVING n > 1 ORDER BY d.id`);
  const docId = Number(sp.doc) || docs[0]?.id;
  if (!docId) return <Empty>Aucun document n'a encore plusieurs versions. Ajoutez une version depuis la page d'un dossier (coller le texte de commission ou amendé).</Empty>;
  const versions = await listVersions(docId);
  const a = versions.find((v) => String(v.id) === sp.a) ?? versions[versions.length - 2] ?? versions[0];
  const b = versions.find((v) => String(v.id) === sp.b) ?? versions[versions.length - 1];
  const pa = await listProvisions(a.id);
  const pb = await listProvisions(b.id);
  const numbers = [...new Set([...pa.map((p) => p.article_number), ...pb.map((p) => p.article_number)])];
  const rows = numbers.map((n) => {
    const x = pa.find((p) => p.article_number === n);
    const y = pb.find((p) => p.article_number === n);
    const state = !x ? "added" : !y ? "removed" : x.text === y.text ? "unchanged" : "modified";
    return { n, x, y, state, diff: x && y && state === "modified" ? wordDiff(x.text, y.text) : null };
  });
  const changed = rows.filter((r) => r.state !== "unchanged").length;
  return (
    <div className="space-y-6">
      <Card className="p-5">
        <form className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Document</span>
            <select name="doc" defaultValue={docId} className="max-w-md rounded-md border border-slate-300 px-2 py-1.5">{docs.map((d) => <option key={d.id} value={d.id}>{d.number ? `n° ${d.number} – ` : ""}{d.title.slice(0, 80)}</option>)}</select></label>
          <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">De</span>
            <select name="a" defaultValue={a.id} className="rounded-md border border-slate-300 px-2 py-1.5">{versions.map((v) => <option key={v.id} value={v.id}>V{v.version_number} · {v.label.slice(0, 40)}</option>)}</select></label>
          <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">À</span>
            <select name="b" defaultValue={b.id} className="rounded-md border border-slate-300 px-2 py-1.5">{versions.map((v) => <option key={v.id} value={v.id}>V{v.version_number} · {v.label.slice(0, 40)}</option>)}</select></label>
          <button className="rounded-md bg-navy-900 px-3 py-1.5 font-medium text-white">Comparer</button>
        </form>
        {(a.is_demo || b.is_demo) ? <p className="mt-3 text-xs text-amber-800">L'une de ces versions est un amendement illustratif et fictif utilisé pour la démonstration – ce n'est pas un texte officiel.</p> : null}
      </Card>
      <p className="text-sm text-slate-600">{changed} article(s) sur {rows.length} modifié(s) entre la V{a.version_number} et la V{b.version_number}.</p>
      {rows.map((r) => (
        <Card key={r.n}>
          <CardHeader title={<span className="font-serif">{(r.y ?? r.x)!.label}</span>} action={
            <Badge tone={r.state === "unchanged" ? "grey" : r.state === "added" ? "green" : r.state === "removed" ? "red" : "amber"}>{({ unchanged: "inchangé", added: "ajouté", removed: "supprimé", modified: "modifié" } as Record<string, string>)[r.state]}</Badge>} />
          <div className="space-y-3 px-5 py-4">
            {r.diff ? (
              <p className="legal-text text-sm">{r.diff.map((part, i) => <span key={i} className={part.type === "added" ? "diff-added" : part.type === "removed" ? "diff-removed" : ""}>{part.text}</span>)}</p>
            ) : <p className="legal-text text-sm text-slate-700">{(r.y ?? r.x)!.text}</p>}
            {r.state !== "unchanged" && r.x?.last_class && (
              <div className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
                La version précédente a été analysée (<ClassificationBadge value={r.x.last_class} /> <StatusBadge value={r.x.last_status} />). Ses constats ne sont peut-être plus valables —
                {r.y ? <> <Link className="font-medium underline" href={`/provisions/${r.y.id}`}>analyser la nouvelle version</Link>.</> : " l'article a été supprimé."}
              </div>
            )}
            {r.state !== "unchanged" && r.y && !r.x?.last_class && <Link href={`/provisions/${r.y.id}`} className="text-xs font-medium text-navy-700 hover:underline">Ouvrir la nouvelle version pour l'analyser →</Link>}
          </div>
        </Card>
      ))}
    </div>
  );
}
