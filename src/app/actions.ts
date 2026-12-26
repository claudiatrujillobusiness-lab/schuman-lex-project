"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { audit, db, logIngestion, now, sha256, storeText, type AnText } from "@/lib/db";
import { splitArticles, memorandumOf } from "@/lib/connectors/an.mjs";
import { fetchBillText, SOURCE_OF_CHAMBER } from "@/lib/connectors/bills.mjs";
import { runAnalysis } from "@/lib/analysis/run";
import { screenVersion, type ScreenResult } from "@/lib/analysis/screen";
import { documentInScope, SCOPE_FROM, SCOPE_TO } from "@/lib/scope";
import { fetchProcedure, processIdOf, summarise } from "@/lib/connectors/ep.mjs";
import { EU_FROM, EU_TO } from "@/lib/scope-dates";
import { can, currentUser, WORKSPACE_USER } from "@/lib/session";
import { runSync, type SyncResult } from "@/lib/sync";
import { isPublicDemo, READ_ONLY_MESSAGE } from "@/lib/mode";
import { assertAccess } from "@/lib/access";
import { asLang, LANG_COOKIE } from "@/lib/lang";
import { cookies } from "next/headers";

export type ActionState = { error?: string; ok?: string } | null;

const DENIED = { error: "Ce lien ne donne pas accès. Ouvrez le lien qui vous a été envoyé." };

async function gate(): Promise<ActionState> {
  if (isPublicDemo()) return { error: READ_ONLY_MESSAGE };
  if (!(await assertAccess())) return DENIED;
  return null;
}

/** Import an official bill text from the Assemblée nationale or the Sénat (URL or document UID). */
export async function importFromAN(_: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await gate();
  if (denied) return denied;
  const user = await currentUser();
  if (!can.importTexts(user.role)) return { error: "L'import n'est pas disponible." };
  const input = String(formData.get("source") ?? "").trim();
  if (!input) return { error: "Collez une URL de texte assemblee-nationale.fr ou senat.fr, ou un UID de document." };
  let dossierId: number;
  let sourceId: string = SOURCE_OF_CHAMBER.AN;
  try {
    const fetched = (await fetchBillText(input)) as { text: AnText; sourceId: string };
    sourceId = fetched.sourceId;
    const text = fetched.text;
    if (!text.articles.length) return { error: "Le texte a été récupéré mais aucun article n'a pu être identifié." };
    const r = await storeText(text, { sourceId, actorId: user.id });
    await logIngestion(sourceId, "succeeded", text.articles.length, `${text.uid}${r.created ? "" : " (unchanged)"}`);
    dossierId = r.dossierId;
    const versionId = r.versionId;
    after(() => screenVersion(versionId, user.id).catch(() => undefined));
  } catch (e) {
    await logIngestion(sourceId, "failed", 0, `${input.slice(0, 120)}: ${e instanceof Error ? e.message : e}`);
    return { error: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/dossiers/${dossierId}`);
}

/** Re-fetch an official document; a changed text becomes a new immutable version. */
export async function checkForUpdates(formData: FormData) {
  if (isPublicDemo() || !(await assertAccess())) return;
  const user = await currentUser();
  if (!can.importTexts(user.role)) return;
  const docId = Number(formData.get("documentId"));
  const conn = await db();
  const doc = await conn.get<{ uid: string; dossier_id: number; source_id: string }>("SELECT uid, dossier_id, source_id FROM legal_documents WHERE id = ?", docId);
  if (!doc || (doc.source_id !== SOURCE_OF_CHAMBER.AN && doc.source_id !== SOURCE_OF_CHAMBER.SN)) return;
  // Only texts in the analysis scope are refreshed (Sept 2025 – Nov 2026).
  if (!(await documentInScope(docId))) return;
  const text = ((await fetchBillText(doc.uid)) as { text: AnText }).text;
  // Compare against the latest *official* version, not the demo one.
  const official = await conn.get<{ checksum: string }>("SELECT checksum FROM document_versions WHERE document_id = ? AND is_demo = 0 ORDER BY version_number DESC LIMIT 1", docId);
  const changed = official?.checksum !== text.checksum;
  if (changed) {
    const r = await storeText(text, { sourceId: doc.source_id, actorId: user.id, versionLabel: `${text.stage ?? "Texte officiel"} (mis à jour)` });
    const versionId = r.versionId;
    after(() => screenVersion(versionId, user.id).catch(() => undefined));
  }
  await logIngestion(doc.source_id, "succeeded", changed ? 1 : 0, `${doc.uid}: ${changed ? "new version stored" : "no change since last collection"}`);
  revalidatePath(`/dossiers/${doc.dossier_id}`);
}

/** Paste a text: either a brand-new working text or a new version of an existing document. */
export async function pasteText(_: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await gate();
  if (denied) return denied;
  const user = await currentUser();
  const body = String(formData.get("text") ?? "").replace(/\r/g, "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const documentId = Number(formData.get("documentId") || 0);
  const label = String(formData.get("label") ?? "").trim();
  if (body.length < 30) return { error: "Collez le texte intégral, avec les intitulés tels que « Article 1er »." };
  const articles = splitArticles(body);
  if (!articles.length) return { error: "Aucun article trouvé. Chaque article doit commencer sur sa propre ligne par « Article 1er », « Article 2 », « Article unique »…" };
  let base: { uid: string; title: string; document_type: string; dossier_ref: string | null } | undefined;
  const conn = await db();
  if (documentId) {
    base = await conn.get<{ uid: string; title: string; document_type: string; dossier_ref: string | null }>(
      `SELECT d.uid, d.title, d.document_type, ld.dossier_ref FROM legal_documents d JOIN legislative_dossiers ld ON ld.id = d.dossier_id WHERE d.id = ?`, documentId);
    if (!base) return { error: "Document introuvable." };
  } else if (!title) {
    return { error: "Donnez un titre au texte." };
  }
  const checksum = sha256(body);
  const text: AnText = {
    uid: base?.uid ?? `LOCAL-${checksum.slice(0, 10).toUpperCase()}`,
    document_type: base?.document_type ?? "Texte de travail (collé)",
    title: base?.title ?? title, short_title: base ? undefined : title, dossier_ref: base?.dossier_ref ?? null,
    date_depot: new Date().toISOString().slice(0, 10), checksum, memorandum: memorandumOf(`\n${body}`), articles, full_text: body,
  };
  const r = await storeText(text, { sourceId: "demo", actorId: user.id, versionLabel: label || (base ? "Version collée" : "Texte de travail collé") });
  const versionId = r.versionId;
  after(() => screenVersion(versionId, user.id).catch(() => undefined));
  revalidatePath("/", "layout");
  redirect(`/dossiers/${r.dossierId}`);
}

export async function analyse(_: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await gate();
  if (denied) return denied;
  const user = await currentUser();
  if (!can.analyse(user.role)) return { error: "L'analyse n'est pas disponible." };
  const provisionId = Number(formData.get("provisionId"));
  const language = formData.get("language") === "en" ? "en" : "fr";
  let id: number | null;
  try {
    id = await runAnalysis(provisionId, user.id, language);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  if (id === null) return { error: "L'analyse n'a pas pu être lancée." };
  revalidatePath("/", "layout");
  redirect(`/provisions/${provisionId}?analysis=${id}`);
}

/** Run the automatic screen again for a text version: it analyses only the articles not yet screened. */
export async function continueScreening(_: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await gate();
  if (denied) return denied;
  const user = await currentUser();
  if (!can.analyse(user.role)) return { error: "L'analyse n'est pas disponible." };
  const versionId = Number(formData.get("versionId"));
  const dossierId = Number(formData.get("dossierId"));
  let r: ScreenResult;
  try {
    r = await screenVersion(versionId, user.id);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath(`/dossiers/${dossierId}`);
  const done = r.analysedBefore + r.analysedNow;
  const why = r.stopped === "daily_limit" ? " La limite quotidienne d'IA a été atteinte ; le reste sera examiné au prochain passage."
    : r.stopped === "out_of_scope" ? ` Ce texte est hors du périmètre de criblage (${SCOPE_FROM} au ${SCOPE_TO}) : il n'est pas examiné.`
    : r.stopped === "batch_complete" ? " Ce lot est terminé ; relancez « Poursuivre le criblage » pour les articles suivants."
    : r.stopped === "no_ai_engine" ? " Le moteur d'IA n'est pas configuré."
    : r.stopped === "repeated_failures" ? " Les appels IA ont échoué à répétition ; réessayez plus tard."
    : r.flagged === 0 ? " Aucun article n'a été signalé par le triage libre."
    : "";
  return { ok: `${done} articles sur ${r.total} criblés (${r.analysedNow} nouveau(x)).${why}` };
}

/** Manual trigger of the scheduled corpus sync (refresh, new bills, continued screening). */
export async function runSyncNow(): Promise<ActionState> {
  const denied = await gate();
  if (denied) return denied;
  const user = await currentUser();
  if (!can.importTexts(user.role)) return { error: "La synchronisation n'est pas disponible." };
  let r: SyncResult;
  try {
    r = await runSync(user.id);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath("/admin");
  if (r.stopped === "disabled") return { error: "La synchronisation automatique est désactivée (SYNC_ENABLED=0)." };
  if (r.stopped === "already_running") return { error: "Une synchronisation est déjà en cours." };
  const errs = r.errors.length > 0 ? ` ${r.errors.length} erreur(s) — voir la page Administration.` : "";
  return { ok: `Synchronisation terminée : ${r.imported} nouveau(x) texte(s) importé(s), ${r.refreshed} texte(s) suivi(s) vérifié(s) dont ${r.refreshedNewVersions} nouvelle(s) version(s), ${r.analysed} article(s) analysé(s).${errs}` };
}

const REVIEW_STATUSES = new Set(["approved", "changes_required", "rejected"]);

export async function review(_: ActionState, formData: FormData): Promise<ActionState> {
  const denied = await gate();
  if (denied) return denied;
  const user = await currentUser();
  if (!can.review(user.role)) return { error: "La relecture n'est pas disponible." };
  const analysisId = Number(formData.get("analysisId"));
  const decision = String(formData.get("decision") ?? "");
  const comments = String(formData.get("comments") ?? "").trim();
  const reviewerName = String(formData.get("reviewerName") ?? "").trim().slice(0, 80);
  if (!reviewerName) return { error: "Indiquez votre nom : il est enregistré avec la relecture." };
  if (!REVIEW_STATUSES.has(decision)) return { error: "Choisissez une décision de relecture." };
  if (decision !== "approved" && !comments) return { error: "Expliquez ce qui doit changer ou pourquoi l'analyse est rejetée." };
  const conn = await db();
  const a = await conn.get<{ status: string; provision_id: number }>("SELECT status, provision_id FROM legal_analyses WHERE id = ?", analysisId);
  if (!a) return { error: "Analyse introuvable." };
  if (decision === "approved" && a.status === "verification_failed") return { error: "Une analyse dont la vérification des citations a échoué ne peut pas être validée." };
  await conn.tx(async (t) => {
    await t.run("INSERT INTO human_reviews (analysis_id, reviewer_id, reviewer_name, review_status, comments, reviewed_at) VALUES (?,?,?,?,?,?)",
      analysisId, WORKSPACE_USER.id, reviewerName, decision, comments || null, now());
    await t.run("UPDATE legal_analyses SET status = ? WHERE id = ?", decision, analysisId);
    await audit(t, reviewerName, `analysis.review.${decision}`, "legal_analysis", analysisId, { reviewer: reviewerName, comments: comments || undefined });
  });
  revalidatePath("/", "layout");
  return { ok: "Relecture enregistrée." };
}

/**
 * On-request EU procedure check (European Parliament Open Data API). One call for one
 * procedure; the result is stored, so the same procedure is not fetched again unless asked.
 */
export async function checkEuProcedure(formData: FormData) {
  if (isPublicDemo() || !(await assertAccess())) return;
  const user = await currentUser();
  const id = processIdOf(formData.get("process"));
  if (!id) redirect(`/?error=invalid#eu`);
  let record: Awaited<ReturnType<typeof fetchProcedure>>;
  try {
    record = await fetchProcedure(id);
  } catch {
    redirect(`/?ref=${encodeURIComponent(id)}&error=unavailable#eu`);
  }
  if (!record) redirect(`/?ref=${encodeURIComponent(id)}&error=notfound#eu`);
  const summary = summarise(record, { from: EU_FROM, to: EU_TO });
  const conn = await db();
  await conn.run(
    `INSERT INTO eu_procedures (process_id, label, title_en, title_fr, procedure_type, current_stage, in_scope, summary, fetched_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(process_id) DO UPDATE SET label = excluded.label, title_en = excluded.title_en, title_fr = excluded.title_fr,
       procedure_type = excluded.procedure_type, current_stage = excluded.current_stage, in_scope = excluded.in_scope,
       summary = excluded.summary, fetched_at = excluded.fetched_at`,
    id, summary.label, summary.title_en, summary.title_fr, summary.type, summary.current_stage, summary.in_scope ? 1 : 0, JSON.stringify(summary), now());
  await audit(conn, user.id, "eu.procedure_checked", "eu_procedure", id, { inScope: summary.in_scope });
  revalidatePath("/");
  const back = String(formData.get("back") ?? "");
  // Came from a dossier page: return there. Otherwise show the check page.
  if (back.startsWith("/dossiers/")) { revalidatePath(back); redirect(back); }
  redirect(`/?ref=${encodeURIComponent(id)}#eu`);
}

/** Sets the interface language (French by default) and returns to the same page. */
export async function setLanguage(formData: FormData) {
  const lang = asLang(formData.get("lang"));
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  const back = String(formData.get("back") ?? "/");
  redirect(back.startsWith("/") && !back.startsWith("//") ? back : "/");
}
