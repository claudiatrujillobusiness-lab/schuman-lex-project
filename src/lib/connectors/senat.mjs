// Connector: Sénat bill texts (projets et propositions de loi).
// The document record (UID, number, type, stage, dossier, date) comes from the Tricoteuses
// Parlement API. The Tricoteuses API carries no article text for Senate bills, so the text is
// read from the official page on senat.fr: /leg/{pjl|ppl}{session year}-{number}.html for a
// text as tabled or a committee text, /leg/tas{session year}-{number}.html for a text adopted
// by the Sénat. Accepts a Tricoteuses Senate document UID (PIONSNR5S479B0945,
// PRJLSNR5S479BTC0348, PRJLSNR5S479BTA0063) or a senat.fr text URL
// (https://www.senat.fr/leg/ppl25-945.html). Returns the same shape as fetchAnText.
import { fetchOfficial, htmlToText, sha256 } from "./html.mjs";
import { memorandumOf, splitArticles } from "./an.mjs";
import { day, getJson } from "./tricoteuses.mjs";

const SENAT = "https://www.senat.fr";
// B = text as tabled, BTC = committee text, BTA = text adopted by the Sénat.
const SENAT_UID_RE = /\b((?:PRJL|PION)SNR5S\d+B(?:TC|TA)?\d+)\b/;
const SENAT_TEXT_URL_RE = /^https?:\/\/(?:www\.)?senat\.fr\/leg\/(pjl|ppl|tas)(\d{2})-(\d+)\.html/i;
const PREFIX = { PRJL: "pjl", PION: "ppl" };
const TYPE_OF_PREFIX = { pjl: "PRJL", ppl: "PION" };

/** True when the input names a Senate bill text: a Senate document UID or a senat.fr text URL. */
export function isSenatInput(input) {
  const s = String(input).trim();
  return SENAT_TEXT_URL_RE.test(s) || (!/^https?:/.test(s) && SENAT_UID_RE.test(s));
}

/**
 * Two-digit session year of a date. The ordinary session opens on 1 October, so a text
 * tabled on 11 September 2026 belongs to session 2025-2026 ("25").
 */
export function sessionYear(date) {
  const y = Number(String(date).slice(0, 4));
  const m = Number(String(date).slice(5, 7));
  return String((m >= 10 ? y : y - 1) % 100).padStart(2, "0");
}

const isAdopted = (uid) => /BTA\d+$/.test(uid);

/** The date that places a text in a session: tabling, or publication for an adopted text. */
const textDate = (doc) => doc.dateDepot || doc.datePublication || doc.dateCreation || null;

/** The senat.fr page of a Senate bill text, or null when the record lacks what the URL needs. */
export function senatTextUrl(doc) {
  const prefix = isAdopted(doc.uid) ? "tas" : PREFIX[doc.typeCode];
  const date = textDate(doc);
  if (!prefix || !doc.numNotice || !date) return null;
  return `${SENAT}/leg/${prefix}${sessionYear(date)}-${String(Number(doc.numNotice)).padStart(3, "0")}.html`;
}

async function senatDocument(uid) {
  const doc = await getJson(`/documents/${encodeURIComponent(uid)}`).then((b) => b.data, (e) => {
    if (/ 404 /.test(e.message)) return null;
    throw e;
  });
  if (!doc) throw new Error(`No Senate document ${uid} in the Tricoteuses Parlement API.`);
  if (doc.chambre !== "SN" || !PREFIX[doc.typeCode]) throw new Error(`${uid} is not a Senate projet or proposition de loi.`);
  return doc;
}

/** The Tricoteuses document record for a Senate UID or senat.fr text URL. */
export async function resolveSenatDocument(input) {
  const s = String(input).trim();
  const url = s.match(SENAT_TEXT_URL_RE);
  if (!url) {
    const uid = s.match(SENAT_UID_RE);
    if (!uid) throw new Error("Please give a senat.fr text URL (…/leg/ppl25-945.html) or a Senate document UID such as PIONSNR5S479B0945.");
    return senatDocument(uid[1]);
  }
  const [, rawPrefix, year, number] = url;
  const prefix = rawPrefix.toLowerCase();
  const body = await getJson("/documents/json", {
    chambre: "SN",
    typeCode: TYPE_OF_PREFIX[prefix] ?? Object.keys(PREFIX),
    numNotice: String(Number(number)),
    perPage: 50,
    select: ["uid", "dateDepot", "datePublication", "dateCreation"],
  });
  const match = body.data.find((d) => isAdopted(d.uid) === (prefix === "tas") && textDate(d) && sessionYear(textDate(d)) === year);
  if (!match) throw new Error(`No Senate text ${prefix}${year}-${number} found in the Tricoteuses Parlement API.`);
  return senatDocument(match.uid);
}

/**
 * Keeps the bill itself from a senat.fr page: from the registration line ("Enregistré à la
 * Présidence du Sénat le …") to the end of the text, before the closing formula of an adopted
 * text ("Délibéré en séance publique …") and the page footer.
 */
export function cropSenatPage(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /^Enregistré à la Présidence du Sénat\b/.test(l));
  const from = start >= 0 ? start : 0;
  const end = lines.findIndex((l, i) => i > from && (/^(Les thèmes associés à ce texte|Page mise à jour le|Partager cette page|Nous suivre sur les réseaux)$/.test(l) || /^Délibéré en séance publique\b/.test(l)));
  return lines.slice(from, end > from ? end : undefined).join("\n");
}

export async function fetchSenatText(input) {
  const doc = await resolveSenatDocument(input);
  const pageUrl = senatTextUrl(doc);
  if (!pageUrl) throw new Error(`No senat.fr page can be derived for ${doc.uid} (missing number or date).`);
  const text = cropSenatPage(htmlToText(await fetchOfficial(pageUrl)));
  return {
    uid: doc.uid,
    chamber: "SN",
    legislature: doc.dataset != null ? String(doc.dataset) : null,
    number: doc.numNotice,
    document_type: doc.denominationStructurelle || doc.typeLibelle || "Texte",
    stage: doc.provenance || null,
    title: doc.titrePrincipal || doc.uid,
    short_title: doc.titrePrincipalCourt || null,
    dossier_ref: doc.dossierRefUid || null,
    date_depot: day(textDate(doc)),
    page_url: pageUrl,
    raw_url: pageUrl,
    // Checksum of the bill text only, so page furniture ("Page mise à jour le …") never
    // creates a new version.
    checksum: sha256(text),
    retrieved_at: new Date().toISOString(),
    memorandum: memorandumOf(`\n${text}`) || doc.exposeMotifsTexte || null,
    articles: splitArticles(text),
    full_text: text,
  };
}
