// Connector: Tricoteuses Parlement API (French Parliament open data, National Assembly and Senate).
// Service: https://parlement.tricoteuses.fr  · documentation: https://parlement.tricoteuses.fr/docs
// Licence of the data: Etalab 2.0. No API key is needed.
// Used for procedural facts (the dossier, its status and its legislative steps, including any
// Conseil constitutionnel decision recorded on a step) and to find the bill texts of a dossier
// (projets et propositions de loi) in both chambers. The bill text itself is read from the
// official chamber site (connectors/an.mjs, connectors/senat.mjs).
export const TRICOTEUSES_BASE = "https://parlement.tricoteuses.fr";
const USER_AGENT = "Schuman Lex prototype (open data reuse)";
const PER_PAGE = 200;

/** GET a Tricoteuses JSON endpoint. An array value repeats the parameter (e.g. select=a&select=b). */
export async function getJson(pathname, params = {}) {
  const url = new URL(pathname, TRICOTEUSES_BASE);
  for (const [k, v] of Object.entries(params)) {
    for (const item of Array.isArray(v) ? v : [v]) url.searchParams.append(k, String(item));
  }
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Tricoteuses ${res.status} for ${pathname}`);
  return res.json();
}

/** "2026-11-10T00:00:00.000Z" -> "2026-11-10"; null stays null. */
export function day(value) {
  return value ? String(value).slice(0, 10) : null;
}

/** One legislative act, reduced to what the app shows. */
export function normalizeActe(a) {
  const conseil = a.numDecisionConseilConstitutionnel
    ? {
        number: a.numDecisionConseilConstitutionnel,
        year: a.anneeDecisionConseilConstitutionnel ?? null,
        decision: a.libelleDecision || a.libelleStatutConclusion || null,
        reason: a.motifConseilConstitutionnel || null,
        url: a.urlConclusionConseilConstitutionnel || null,
      }
    : null;
  return {
    uid: a.uid,
    date: day(a.dateActe),
    chamber: a.chambre ?? null,
    label: a.libelleCourtActe || a.nomCanonique || "Legislative act",
    adoption: a.adoption ?? null,
    conseil,
  };
}

/** All legislative acts of a dossier, oldest first (undated acts last). */
export async function fetchActes(dossierUid) {
  const acts = [];
  for (let page = 1; ; page++) {
    const body = await getJson("/actesLegislatifs/json", { dossierRefUid: dossierUid, perPage: PER_PAGE, page });
    acts.push(...body.data);
    if (body.data.length < PER_PAGE) break;
  }
  return acts
    .map(normalizeActe)
    .sort((x, y) => (x.date ?? "9999") < (y.date ?? "9999") ? -1 : (x.date ?? "9999") > (y.date ?? "9999") ? 1 : 0);
}

/** The dossier that a document belongs to, its status, and its legislative steps. */
export async function fetchDocumentSteps(documentUid) {
  const doc = (await getJson(`/documents/${encodeURIComponent(documentUid)}`)).data;
  if (!doc?.dossierRefUid) throw new Error(`No dossier found for ${documentUid}`);
  const dossier = (await getJson(`/dossiers/${encodeURIComponent(doc.dossierRefUid)}`)).data;
  return {
    document_uid: documentUid,
    dossier_uid: doc.dossierRefUid,
    dossier_title: dossier.titre ?? null,
    dossier_number: dossier.numero ?? null,
    procedure: dossier.libelleProcedure ?? null,
    dossier_status: dossier.statut ?? null,
    deposited_on: day(dossier.dateDepot),
    last_act_on: day(dossier.dateDernierActe),
    dossier_url: `${TRICOTEUSES_BASE}/dossiers/${doc.dossierRefUid}`,
    senat_signet: dossier.senatSignet ?? null,
    senat_url: dossier.senatChemin ?? null,
    steps: await fetchActes(doc.dossierRefUid),
    fetched_at: new Date().toISOString(),
  };
}

/**
 * The Senate track of a dossier that the Assemblée nationale transmitted to the Sénat.
 * The Senate's own signet (e.g. "pjlf2027") and page come from the dossier record;
 * the Senate's steps are the legislative acts recorded with chambre "SN".
 * Returns null when the dossier has no Senate track.
 */
export async function fetchSenateTrack(dossierUid) {
  const dossier = (await getJson(`/dossiers/${encodeURIComponent(dossierUid)}`)).data;
  if (!dossier) throw new Error(`No dossier ${dossierUid}`);
  const steps = (await fetchActes(dossierUid)).filter((s) => s.chamber === "SN");
  if (!dossier.senatSignet && steps.length === 0) return null;
  return {
    dossier_uid: dossierUid,
    senat_signet: dossier.senatSignet ?? null,
    senat_url: dossier.senatChemin ?? null,
    dossier_status: dossier.statut ?? null,
    steps,
    fetched_at: new Date().toISOString(),
  };
}

/** Document types that are bill texts: projet de loi and proposition de loi. */
export const BILL_TYPE_CODES = ["PRJL", "PION"];

/**
 * True for a dossier on a bill (projet or proposition de loi: ordinary, organic, constitutional,
 * finance, social security, treaty ratification), false for resolutions, inquiries and petitions.
 */
export function isBillDossier(dossier) {
  const p = String(dossier.libelleProcedure ?? "").toLowerCase();
  if (/résolution|commission d.enquête|pétition/.test(p)) return false;
  return /\bloi\b|ratification/.test(p);
}

/**
 * The bill texts of a dossier (texts as tabled, committee texts and texts adopted), newest
 * first, undated texts last. `chambers` limits them to "AN" (Assemblée nationale) and/or
 * "SN" (Sénat); the API is asked only for those chambers.
 */
export async function fetchBillDocuments(dossierUid, { chambers = ["AN", "SN"] } = {}) {
  const body = await getJson("/documents/json", {
    dossierRefUid: dossierUid,
    chambre: chambers,
    typeCode: BILL_TYPE_CODES,
    perPage: 100,
    select: ["uid", "chambre", "typeCode", "provenance", "dateDepot", "numNotice", "denominationStructurelle"],
  });
  return body.data
    .filter((d) => chambers.includes(d.chambre))
    .map((d) => ({
      uid: d.uid,
      chamber: d.chambre,
      document_type: d.denominationStructurelle ?? null,
      number: d.numNotice ?? null,
      stage: d.provenance ?? null,
      deposited_on: day(d.dateDepot),
    }))
    .sort((x, y) => (y.deposited_on ?? "") < (x.deposited_on ?? "") ? -1 : (y.deposited_on ?? "") > (x.deposited_on ?? "") ? 1 : 0);
}
