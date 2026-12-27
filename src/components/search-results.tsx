import Link from "next/link";
import { Card } from "@/components/ui";
import { browseDossiers, searchTexts } from "@/lib/text-search";
import { dossierLights } from "@/lib/queries";
import { billLight } from "@/lib/concepts";
import { searchTricoteuses } from "@/lib/tricoteuses-search";
import { formatDate } from "@/lib/text";
import { t, type Lang } from "@/lib/lang";
import { ImportDocumentButton } from "@/components/forms";
import { can, currentUser } from "@/lib/session";
import { isPublicDemo } from "@/lib/mode";

// The search results and box, shared by the Search page and the dashboard search section.
function excerpt(text: string, q: string): string {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  const start = Math.max(0, i - 120);
  const end = Math.min(text.length, i + q.length + 160);
  return `${start > 0 ? "… " : ""}${text.slice(start, end)}${end < text.length ? " …" : ""}`;
}

export function SearchBox({ q, action = "/search", lang = "fr" }: { q: string; action?: string; lang?: Lang }) {
  return (
    <form action={action} className="mb-6 flex flex-wrap gap-2">
      <label htmlFor="q" className="sr-only">{t(lang, "Search topics and laws")}</label>
      <input id="q" name="q" defaultValue={q} placeholder="e.g. réseaux sociaux, logement, mineurs…"
        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm shadow-sm transition focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15" />
      <button className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-navy-800">{t(lang, "Search")}</button>
    </form>
  );
}

export async function LawsList({ lang = "fr" }: { lang?: Lang }) {

    // Empty search: every law held in Schuman Lex, the same laws as the Reports page.
    const all = await browseDossiers();
    const counts = new Map((await dossierLights()).map((b) => [b.id, billLight(b.classes)]));
    return (
      <>
        <p className="mb-4 max-w-2xl text-[15px] leading-relaxed text-slate-600">{t(lang, "Type a topic, a law or an article keyword to search. Every law in Schuman Lex is listed below.")}</p>
        <div id="lois" className="mt-8 scroll-mt-20">
        <Card className="p-5">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-600">{t(lang, "All laws")} ({all.length})</p>
          <ul className="space-y-2 text-sm">
            {all.map((d) => (
              <li key={d.id}>
                <Link className="text-navy-700 hover:underline" href={`/dossiers/${d.id}`}>{d.short_title || d.title}</Link>{" "}
                <span className="text-xs text-slate-500">{d.dossier_ref}</span>
                {counts.get(d.id) && <span className="ml-2 text-xs text-slate-600">· {counts.get(d.id)!.analysed}/{counts.get(d.id)!.total} articles analysés</span>}
              </li>
            ))}
          </ul>
        </Card>
        </div>
      </>
    );
}

export async function SearchResults({ q, action = "/search", lang = "fr" }: { q: string; action?: string; lang?: Lang }) {
  if (!q) return null;
  const [local, live, user] = await Promise.all([searchTexts(q), searchTricoteuses(q), currentUser()]);
  const canImport = !isPublicDemo() && can.importTexts(user.role);
  const none = local.dossiers.length + local.documents.length + local.provisions.length === 0;

  return (
    <>
      <section className="mb-8">
        <h2 className="mb-2 font-serif text-2xl font-bold tracking-tight text-navy-900">{t(lang, "In Schuman Lex")}</h2>
        {none && <p className="text-sm text-slate-600">{t(lang, "No text in Schuman Lex matches")} “{q}”.</p>}

        {local.demonstrations.length > 0 && (
          <Card className="mb-4 p-5">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-600">{t(lang, "Demonstration")}</p>
            <ul className="space-y-2 text-sm">
              {local.demonstrations.map((d) => (
                <li key={d.href}><Link className="text-navy-700 hover:underline" href={d.href}>{d.title}</Link> <span className="text-xs text-slate-500">{t(lang, "worked example with an illustrative, fictitious amendment")}</span></li>
              ))}
            </ul>
          </Card>
        )}

        {local.dossiers.length > 0 && (
          <Card className="mb-4 p-5">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-600">{t(lang, "Dossiers")}</p>
            <ul className="space-y-2 text-sm">
              {local.dossiers.map((d) => (
                <li key={d.id}><Link className="text-navy-700 hover:underline" href={`/dossiers/${d.id}`}>{d.short_title || d.title}</Link> <span className="text-xs text-slate-500">{d.dossier_ref}</span></li>
              ))}
            </ul>
          </Card>
        )}

        {local.documents.length > 0 && (
          <Card className="mb-4 p-5">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-600">{t(lang, "Texts")}</p>
            <ul className="space-y-2 text-sm">
              {local.documents.map((d) => (
                <li key={d.id}><Link className="text-navy-700 hover:underline" href={`/dossiers/${d.dossier_id}`}>{d.title}</Link> <span className="text-xs text-slate-500">{d.document_type} · {d.uid}</span></li>
              ))}
            </ul>
          </Card>
        )}

        {local.provisions.length > 0 && (
          <Card className="mb-4 p-5">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-600">{t(lang, "Articles")}</p>
            <ul className="space-y-3 text-sm">
              {local.provisions.map((p) => (
                <li key={p.id}>
                  <Link className="font-serif text-navy-900 hover:underline" href={`/provisions/${p.id}`}>{p.label}</Link>
                  <span className="text-xs text-slate-500"> · {p.document_title}</span>
                  {p.illustrative ? <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">{t(lang, "Illustrative, fictitious amendment")}</span> : null}
                  <p className="mt-1 text-slate-600">{excerpt(p.text, q)}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-serif text-2xl font-bold tracking-tight text-navy-900">{t(lang, "Assemblée nationale bills")}</h2>
        <p className="mb-4 max-w-2xl text-[13px] leading-relaxed text-slate-500">{t(lang, "Projets et propositions de loi. Live results from the Tricoteuses Parlement API (Etalab 2.0). Not analysed until imported. To work on a Senate text, import it by its senat.fr URL or UID.")}</p>
        {live.error && <p className="text-sm text-slate-600">{t(lang, "The Tricoteuses service did not answer. Try again later.")}</p>}
        {!live.error && live.hits.length === 0 && <p className="text-sm text-slate-600">{t(lang, "No bill matches")} “{q}”.</p>}
        {live.hits.length > 0 && (
          <Card className="p-5">
            <ul className="space-y-4 text-sm">
              {live.hits.map((h) => (
                <li key={h.uid}>
                  <span className="text-navy-900">{h.titre ?? h.uid}</span>
                  <span className="block text-xs text-slate-500">
                    {h.chambre === "SN" ? "Sénat" : "Assemblée nationale"} · {h.libelleProcedure ?? "—"} · n° {h.numero?.trim() || "—"} · {h.uid}{h.statut ? ` · ${h.statut}` : ""}
                    {h.senatChemin && <> · <a className="underline" href={h.senatChemin} target="_blank" rel="noreferrer">senat.fr ↗</a></>}
                  </span>
                  {h.documents.length > 0 && (
                    <ul className="mt-2 space-y-1.5 border-l-2 border-slate-100 pl-3">
                      {h.documents.map((d) => (
                        <li key={d.uid} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                          <span>
                            {d.chamber === "SN" ? "Sénat" : "Assemblée nationale"} · {d.document_type ?? t(lang, "Text")}{d.number ? ` n° ${d.number}` : ""}
                            {d.stage ? ` · ${d.stage}` : ""}{d.deposited_on ? ` · ${formatDate(d.deposited_on)}` : ""} · <span className="text-slate-400">{d.uid}</span>
                          </span>
                          {canImport && <ImportDocumentButton uid={d.uid} lang={lang} />}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
        <p className="mt-3 text-xs text-slate-500">{t(lang, "Searched")} {formatDate(new Date().toISOString())}.</p>
      </section>
    </>
  );
}
