import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { listDossiers } from "@/lib/queries";
import { Card, Loading, PageHeader } from "@/components/ui";

export const metadata = { title: "Rapports" };

export default function ReportsPage() {
  return (
    <>
      <PageHeader eyebrow="Évaluations" title="Rapports">
        Évaluations constitutionnelles article par article, par dossier, imprimables en PDF ou exportables en tableur (CSV). Les constats qui ont échoué à la vérification des citations ne sont jamais inclus.
      </PageHeader>
      <Suspense fallback={<Loading />}><List /></Suspense>
    </>
  );
}

async function List() {
  await connection();
  const rows = await listDossiers();
  return (
    <Card className="divide-y divide-slate-100">
      {rows.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-navy-900">{d.short_title || d.title}</p>
            <p className="text-xs text-slate-500">{d.analyses} analyse(s) · {d.provisions} article(s)</p>
          </div>
          <div className="flex gap-2 text-sm">
            <Link href={`/reports/${d.id}`} className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-navy-900 hover:bg-navy-50">Ouvrir le rapport</Link>
            <a href={`/api/reports/${d.id}/csv`} className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-navy-900 hover:bg-navy-50">CSV</a>
          </div>
        </div>
      ))}
    </Card>
  );
}
