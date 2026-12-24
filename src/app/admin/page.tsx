import { Suspense } from "react";
import { connection } from "next/server";
import { db, sha256 } from "@/lib/db";
import { Badge, Card, CardHeader, Loading, PageHeader } from "@/components/ui";
import { SyncForm } from "@/components/forms";
import { SYNC_ENABLED } from "@/lib/sync";
import { formatDateTime } from "@/lib/text";
import { isPublicDemo } from "@/lib/mode";
import { claudeConfigured } from "@/lib/analysis/claude";

export const metadata = { title: "Administration" };

export default function AdminPage() {
  return (
    <>
      <PageHeader eyebrow="Gouvernance" title="Administration">
        Sources de données, historique des imports, enregistrements des exécutions d'IA et journal d'audit infalsifiable.
      </PageHeader>
      <Suspense fallback={<Loading />}><Admin /></Suspense>
    </>
  );
}

async function Admin() {
  await connection();
  const conn = await db();
  const sources = await conn.all<{ id: string; name: string; institution: string; jurisdiction: string; base_url: string | null; integration: string; status: string; notes: string }>("SELECT * FROM sources ORDER BY CASE status WHEN 'connected' THEN 0 WHEN 'planned' THEN 1 ELSE 2 END, jurisdiction");
  const jobs = await conn.all<{ id: number; source_id: string; started_at: string; status: string; items: number; message: string }>("SELECT * FROM ingestion_jobs ORDER BY id DESC LIMIT 15");
  const syncJobs = await conn.all<{ id: number; started_at: string; status: string; items: number; message: string }>("SELECT * FROM ingestion_jobs WHERE message LIKE 'sync:%' ORDER BY id DESC LIMIT 5");
  const syncEnabled = SYNC_ENABLED;
  const runs = await conn.all<{ id: number; analysis_id: number | null; engine: string; model: string | null; status: string; input_tokens: number | null; output_tokens: number | null; duration_ms: number; error: string | null; created_at: string }>("SELECT * FROM model_runs ORDER BY id DESC LIMIT 15");
  const log = await conn.all<{ id: number; at: string; actor_id: string | null; action: string; entity: string | null; entity_id: string | null; details: string | null; prev_hash: string | null; hash: string; display_name: string | null }>("SELECT l.*, u.display_name FROM audit_logs l LEFT JOIN users u ON u.id = l.actor_id ORDER BY l.id");
  // Recompute the hash chain to detect tampering.
  let prev = "";
  let brokenAt: number | null = null;
  for (const l of log) {
    const h = sha256([prev, l.at, l.actor_id ?? "", l.action, l.entity ?? "", l.entity_id ?? "", l.details ?? ""].join("|"));
    if (h !== l.hash || (l.prev_hash ?? "") !== prev) { brokenAt = l.id; break; }
    prev = l.hash;
  }
  const tone = (s: string) => (s === "connected" || s === "succeeded" ? "green" : s === "planned" ? "amber" : s === "failed" ? "red" : "grey");
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Configuration" />
        <dl className="grid gap-x-8 gap-y-2 px-5 py-4 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">Moteur de raisonnement</dt><dd>{claudeConfigured() ? "IA, avec repli côté serveur en cas de refus" : "Par règles (IA non configurée)"}</dd></div>
          <div><dt className="text-xs text-slate-500">Vérification</dt><dd>Contrôle déterministe des citations mot pour mot par rapport aux textes officiels enregistrés</dd></div>
          <div><dt className="text-xs text-slate-500">Classement des données</dt><dd>Textes officiels publics uniquement (prototype). Aucun document parlementaire confidentiel.</dd></div>
          <div><dt className="text-xs text-slate-500">Authentification</dt><dd>{isPublicDemo() ? <><Badge tone="green">Démonstration publique en lecture seule</Badge> – aucun compte ; toute modification désactivée</> : <><Badge tone="blue">Secret link</Badge> – anyone with the link can use the workspace; no accounts</>}</dd></div>
        </dl>
      </Card>
      {!isPublicDemo() && (
      <Card>
        <CardHeader title="Synchronisation" subtitle="Mise à jour quotidienne des textes suivis et import des nouveaux textes déposés à l'Assemblée nationale" />
        <div className="space-y-4 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <Badge tone={syncEnabled ? "green" : "red"}>{syncEnabled ? "Active" : "Désactivée (SYNC_ENABLED=0)"}</Badge>
            <span className="text-xs">Cron Vercel : quotidien à 5 h UTC sur /api/sync — nécessite CRON_SECRET sur Vercel.</span>
          </div>
          <SyncForm />
          {syncJobs.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-100">
                  {syncJobs.map((j) => (
                    <tr key={j.id}>
                      <td className="px-1 py-2 text-xs text-slate-500">{formatDateTime(j.started_at)}</td>
                      <td className="px-1 py-2"><Badge tone={tone(j.status)}>{j.status}</Badge></td>
                      <td className="px-1 py-2 text-xs text-slate-600">{j.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
      )}
      <Card>
        <CardHeader title="Sources de données juridiques" subtitle="Champ de juridiction dès le départ : FR aujourd'hui, UE / CA / AU dans des phases ultérieures" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {sources.map((s) => (
                <tr key={s.id}>
                  <td className="px-5 py-3"><p className="font-medium text-navy-900">{s.name}</p><p className="text-xs text-slate-500">{s.institution} · {s.integration}</p></td>
                  <td className="px-3 py-3"><Badge tone="blue">{s.jurisdiction}</Badge></td>
                  <td className="px-3 py-3"><Badge tone={tone(s.status)}>{s.status}</Badge></td>
                  <td className="px-3 py-3 text-xs text-slate-500">{s.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Imports de données" />
          <ul className="divide-y divide-slate-100 text-sm">
            {jobs.map((j) => <li key={j.id} className="flex items-start justify-between gap-3 px-5 py-2.5"><span><span className="font-medium text-navy-900">{j.source_id}</span> · {j.items} élément(s)<span className="block text-xs text-slate-500">{j.message}</span></span><span className="text-right text-xs text-slate-500"><Badge tone={tone(j.status)}>{j.status}</Badge><br />{formatDateTime(j.started_at)}</span></li>)}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Exécutions d'IA" subtitle="Traçabilité de chaque analyse" />
          {runs.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">Aucune exécution d'IA pour l'instant.</p> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {runs.map((r) => <li key={r.id} className="px-5 py-2.5"><div className="flex justify-between gap-2"><span>{r.engine === "claude" ? "AI" : r.engine} {r.analysis_id && `· analyse n° ${r.analysis_id}`}</span><Badge tone={tone(r.status)}>{r.status}</Badge></div><p className="text-xs text-slate-500">{formatDateTime(r.created_at)} · {Math.round(r.duration_ms / 1000)} s{r.input_tokens ? ` » ${r.input_tokens} in / ${r.output_tokens} out tokens` : ""}{r.error ? ` » ${r.error}` : ""}</p></li>)}
            </ul>
          )}
        </Card>
      </div>
      <Card>
        <div id="audit" className="scroll-mt-20" />
        <CardHeader title="Journal d'audit" subtitle={brokenAt === null ? `${log.length} entrées · chaîne d'empreintes intacte` : `Chaîne d'empreintes rompue à l'entrée n° ${brokenAt}`}
          action={<Badge tone={brokenAt === null ? "green" : "red"}>{brokenAt === null ? "✓ Vérifié" : "Altération détectée"}</Badge>} />
        <div className="max-h-[28rem] overflow-y-auto">
          <table className="w-full text-xs">
            <tbody className="divide-y divide-slate-100">
              {[...log].reverse().map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap px-5 py-2 text-slate-500">#{l.id} · {formatDateTime(l.at)}</td>
                  <td className="px-3 py-2 font-medium text-navy-900">{l.action}</td>
                  <td className="px-3 py-2 text-slate-600">{l.display_name ?? "Système"}{l.entity ? ` » ${l.entity} ${l.entity_id ?? ""}` : ""}</td>
                  <td className="px-3 py-2 font-mono text-slate-400">{l.hash.slice(0, 12)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
