"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { analyse, continueScreening, importFromAN, pasteText, review, runSyncNow, type ActionState } from "@/app/actions";
import { t, type Lang } from "@/lib/lang";

const input = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15";

function Submit({ children, pending: pendingLabel, variant = "primary" }: { children: React.ReactNode; pending: string; variant?: "primary" | "secondary" }) {
  const { pending } = useFormStatus();
  const cls = variant === "primary" ? "bg-navy-900 text-white hover:bg-navy-800" : "border border-slate-300 bg-white text-navy-900 hover:bg-navy-50";
  return (
    <button type="submit" disabled={pending} className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium disabled:cursor-wait disabled:opacity-70 ${cls}`}>
      {pending && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {pending ? pendingLabel : children}
    </button>
  );
}

function Message({ state }: { state: ActionState }) {
  if (!state) return null;
  if (state.error) return <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>;
  if (state.ok) return <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.ok}</p>;
  return null;
}

export function ImportForm({ lang = "fr" }: { lang?: Lang }) {
  const [state, action] = useActionState(importFromAN, null);
  return (
    <form action={action} className="space-y-3">
      <label className="block text-sm font-medium text-navy-900" htmlFor="source">{t(lang, "Assemblée nationale or Sénat text URL, or document UID")}</label>
      <input id="source" name="source" className={input} placeholder="https://www.assemblee-nationale.fr/dyn/17/textes/l17b3461_proposition-loi  ·  https://www.senat.fr/leg/ppl25-945.html  ·  PIONANR5L17B3461" />
      <p className="text-xs text-slate-500">{t(lang, "Fetched from the official sources: Assemblée nationale open data, or senat.fr with the document record from the Tricoteuses Parlement API. Re-importing a changed text stores a new version; existing versions are never overwritten.")}</p>
      <Message state={state} />
      <Submit pending={t(lang, "Fetching the official text…")}>{t(lang, "Import official text")}</Submit>
    </form>
  );
}

/** One-click import of a bill text listed in the live search results. */
export function ImportDocumentButton({ uid, lang = "fr" }: { uid: string; lang?: Lang }) {
  const [state, action] = useActionState(importFromAN, null);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="source" value={uid} />
      <Submit pending={t(lang, "Importing…")} variant="secondary">{t(lang, "Import")}</Submit>
      <Message state={state} />
    </form>
  );
}

export function PasteForm({ documentId, documentTitle, lang = "fr" }: { documentId?: number; documentTitle?: string; lang?: Lang }) {
  const [state, action] = useActionState(pasteText, null);
  return (
    <form action={action} className="space-y-3">
      {documentId ? (
        <>
          <input type="hidden" name="documentId" value={documentId} />
          <p className="text-sm text-slate-600">{t(lang, "New version of")} <span className="font-medium text-navy-900">{documentTitle}</span>, {t(lang, "e.g. the committee text or an amended version.")}</p>
          <input name="label" className={input} placeholder={t(lang, "Version label, e.g. « Texte de la commission »")} />
        </>
      ) : (
        <input name="title" className={input} placeholder={t(lang, "Title of the working text")} />
      )}
      <textarea name="text" rows={8} className={`${input} font-serif`} placeholder={"Article 1er\nLe code … est ainsi modifié : …\n\nArticle 2\n…"} />
      <Message state={state} />
      <Submit pending={t(lang, "Splitting into articles…")} variant="secondary">{documentId ? t(lang, "Store new version") : t(lang, "Create working text")}</Submit>
    </form>
  );
}

/** Resumes the automatic screen for a text version (the articles not yet screened). */
export function ScreenForm({ versionId, dossierId, remaining, lang = "fr" }: { versionId: number; dossierId: number; remaining: number; lang?: Lang }) {
  const [state, action] = useActionState(continueScreening, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="versionId" value={versionId} />
      <input type="hidden" name="dossierId" value={dossierId} />
      <p className="text-xs text-slate-500">{remaining} {t(lang, "article(s) not yet screened. The screen runs automatically when a text is stored; use this to resume it after the daily AI limit.")}</p>
      <Message state={state} />
      <Submit pending={t(lang, "Screening…")} variant="secondary">{t(lang, "Continue screening")}</Submit>
    </form>
  );
}

/** Manual trigger of the scheduled sync (admin page). */
export function SyncForm() {
  const [state, action] = useActionState(runSyncNow, null);
  return (
    <form action={action} className="space-y-2">
      <p className="text-xs text-slate-500">Met à jour les textes suivis, importe les nouveaux textes déposés à l'Assemblée nationale et reprend le criblage automatique. Un cron Vercel exécute le même parcours chaque jour à 5 h UTC.</p>
      <Message state={state} />
      <Submit pending="Synchronisation en cours…">Lancer la synchronisation maintenant</Submit>
    </form>
  );
}

export function AnalyseForm({ provisionId, engine, lang = "fr" }: { provisionId: number; engine: string; lang?: Lang }) {
  const [state, action] = useActionState(analyse, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="provisionId" value={provisionId} />
      <div className="flex flex-wrap items-center gap-3">
        <Submit pending={engine !== "rule-based" ? t(lang, "Analysing (retrieval, reasoning, verification)… up to a few minutes") : t(lang, "Analysing…")}>{t(lang, "Analyse constitutionnelle")}</Submit>
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          {t(lang, "Language")}
          <select name="language" defaultValue={lang} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
            <option value="en">English</option>
            <option value="fr">Français</option>
          </select>
        </label>
      </div>
      <Message state={state} />
    </form>
  );
}

export function ReviewForm({ analysisId, canApprove, lang = "fr" }: { analysisId: number; canApprove: boolean; lang?: Lang }) {
  const [state, action] = useActionState(review, null);
  const [decision, setDecision] = useState(canApprove ? "approved" : "changes_required");
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="analysisId" value={analysisId} />
      <input name="reviewerName" required maxLength={80} className={input} placeholder={t(lang, "Your name (recorded with the review)")} />
      <fieldset className="flex flex-wrap gap-2">
        {[
          ["approved", t(lang, "Approve"), canApprove],
          ["changes_required", t(lang, "Changes required"), true],
          ["rejected", t(lang, "Reject"), true],
        ].map(([v, l, enabled]) => (
          <label key={v as string} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${decision === v ? "border-navy-700 bg-navy-50 text-navy-900" : "border-slate-300 text-slate-600"} ${enabled ? "" : "cursor-not-allowed opacity-40"}`}>
            <input type="radio" name="decision" value={v as string} checked={decision === v} disabled={!enabled} onChange={() => setDecision(v as string)} className="accent-navy-900" />
            {l}
          </label>
        ))}
      </fieldset>
      <textarea name="comments" rows={3} className={input} placeholder={decision === "approved" ? t(lang, "Optional comment for the report") : t(lang, "What must change, or why is it rejected? (required)")} />
      <Message state={state} />
      <Submit pending={t(lang, "Recording…")}>{t(lang, "Record review")}</Submit>
    </form>
  );
}
