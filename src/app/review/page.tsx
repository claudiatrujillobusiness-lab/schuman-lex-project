import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { reviewQueue } from "@/lib/queries";
import { Card, ClassificationBadge, Empty, Loading, PageHeader, StatusBadge } from "@/components/ui";
import { formatDateTime } from "@/lib/text";
import { can, currentUser } from "@/lib/session";

export const metadata = { title: "Relecture constitutionnelle" };

export default function ReviewPage() {
  return (
    <>
      <PageHeader eyebrow="Suivi" title="Relecture constitutionnelle">
        Chaque analyse est générée par IA et publiée sans approbation humaine. Chacune est signalée comme telle : c'est un résultat d'examen, non un avis juridique.
      </PageHeader>
      <Suspense fallback={<Loading />}><Queue /></Suspense>
    </>
  );
}

async function Queue() {
  await connection();
  const user = await currentUser();
  const rows = (await reviewQueue()).filter((r) => can.seeDrafts(user.role) || r.status === "approved" || r.status === "screened");
  if (!rows.length) return <Empty>Aucune analyse pour l'instant.</Empty>;
  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="px-5 py-2 font-medium">Article</th><th className="px-3 py-2 font-medium">Résultat d'examen</th><th className="px-3 py-2 font-medium">Statut</th><th className="px-3 py-2 font-medium">Moteur</th><th className="px-3 py-2 font-medium">Created</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-navy-50/40">
                <td className="px-5 py-3">
                  <Link href={`/provisions/${r.provision_id}?analysis=${r.id}`} className="font-medium text-navy-900 hover:underline">{r.label}</Link>
                  <p className="max-w-md truncate text-xs text-slate-500">{r.doc_title} · V{r.version_number} · {r.findings} constat(s)</p>
                </td>
                <td className="px-3 py-3"><ClassificationBadge value={r.overall_classification} /></td>
                <td className="px-3 py-3"><StatusBadge value={r.status} /></td>
                <td className="px-3 py-3 text-slate-600">{r.engine === "rule-based" ? "règles" : "IA"}</td>
                <td className="px-3 py-3 text-xs text-slate-500">{formatDateTime(r.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
