import { fold } from "../text";
import { packText, type SourcePack } from "./pack";

// Citation guard: finds every legal source mentioned in the AI's prose
// (constitutional articles, decisions, statutes, code articles, courts,
// treaties, EU law) and checks it can be traced to the source pack. A mention
// that cannot be traced is treated as a possible hallucination.

export type UnresolvedCitation = { mention: string; reason: string };

const norm = (s: string) => fold(s).replace(/[‐-―−]/g, "-").replace(/[’`ʼ]/g, "'").replace(/\s+/g, " ");

const INSTRUMENTS: { re: string; refPrefix: string; packRe: string }[] = [
  { re: "constitution", refPrefix: "C1958-art-", packRe: "constitution" },
  { re: "d(?:e|é)claration(?: des droits de l'homme(?: et du citoyen)?)?|ddhc|declaration of the rights of man(?: and of the citizen)?", refPrefix: "DDHC-art-", packRe: "declaration|ddhc" },
  { re: "charte(?: de l'environnement)?|charter for the environment|environmental charter|environment charter", refPrefix: "CE2004-art-", packRe: "charte" },
];

// Courts, treaties and bodies of law outside the prototype corpus. A mention is
// accepted only if the same source also appears in the pack (e.g. quoted in
// the bill's explanatory memorandum or in a Council decision).
const EXTERNAL: { label: string; mention: RegExp; inPack: string[] }[] = [
  { label: "Convention européenne des droits de l’homme", mention: /\b(echr|cedh|european convention|convention europeenne)\b/, inPack: ["convention europeenne", "cedh"] },
  { label: "Cour européenne des droits de l’homme", mention: /\b(ecthr|european court of human rights|cour europeenne des droits)\b/, inPack: ["cour europeenne des droits"] },
  { label: "Cour de justice de l’UE", mention: /\b(cjeu|cjue|court of justice|cour de justice)\b/, inPack: ["cour de justice"] },
  { label: "Charte des droits fondamentaux de l’UE", mention: /\b(charter of fundamental rights|charte des droits fondamentaux)\b/, inPack: ["charte des droits fondamentaux"] },
  { label: "RGPD", mention: /\b(gdpr|rgpd|general data protection regulation|reglement general sur la protection des donnees)\b/, inPack: ["reglement general sur la protection", "rgpd", "2016/679"] },
  { label: "Directive ou règlement de l’UE", mention: /\b(directive|regulation \(eu\)|reglement \(ue\)|ai act)\b/, inPack: ["directive", "reglement (ue)", "reglement europeen"] },
  { label: "Conseil d'État", mention: /\b(conseil d'etat|council of state)\b/, inPack: ["conseil d'etat"] },
  { label: "Cour de cassation", mention: /\b(cour de cassation|court of cassation)\b/, inPack: ["cour de cassation"] },
];

function instrumentMatches(m: string) {
  return INSTRUMENTS.find((i) => new RegExp(`^(?:${i.re})`).test(m));
}

/** Returns every legal mention in `text` that cannot be traced to the pack. */
export function unresolvedCitations(text: string, pack: SourcePack): UnresolvedCitation[] {
  const t = norm(text);
  const corpus = norm(packText(pack));
  const refIds = new Set(pack.references.map((r) => r.id));
  const decisionNums = new Set(pack.decisions.map((d) => norm(d.id).split(" ")[0]));
  const out: UnresolvedCitation[] = [];
  const add = (mention: string, reason: string) => { if (!out.some((o) => o.mention === mention)) out.push({ mention, reason }); };

  // 1. Constitutional Council (or other) decision numbers: 2009-580 DC, 2010-14/22 QPC
  for (const m of t.matchAll(/\b(\d{2,4}-\d{1,4}(?:\/\d{1,4})?)\s*(dc|qpc|l|fnr)\b/g)) {
    if (!decisionNums.has(m[1]) && !corpus.includes(m[1])) add(`${m[1]} ${m[2].toUpperCase()}`, "decision not among the sources supplied");
  }

  // 2. Articles of the Constitution / Declaration / Charter
  const instAlt = INSTRUMENTS.map((i) => i.re).join("|");
  const artRe = new RegExp(`\\b(?:articles?|art\\.)\\s+(\\d+(?:-\\d+)?|premier|1er|first)\\s*(?:,\\s*)?(?:(?:of|de|du)\\s+)?(?:the\\s+|la\\s+|l')?(?:(?:1958|1789|2004)\\s+)?(${instAlt})(?:\\s+(?:de\\s+)?(?:1958|1789|2004))?`, "g");
  const artRe2 = new RegExp(`\\b(${instAlt})\\s*(?:,|–|-)?\\s*(?:art(?:icle|\\.)?)\\s+(\\d+(?:-\\d+)?|premier|1er)\\b`, "g");
  const checkArticle = (rawNum: string, instText: string, mention: string) => {
    const inst = instrumentMatches(instText);
    if (!inst) return;
    const num = /^(premier|1er|first)$/.test(rawNum) ? "1" : rawNum;
    if (refIds.has(`${inst.refPrefix}${num}`)) return;
    // Also accepted if the pack itself cites that article (e.g. a decision passage).
    const cited = new RegExp(`articles?\\s+${num.replace("-", "\\-")}(?![\\d-])[^\\n]{0,80}?(?:${inst.packRe})`).test(corpus)
      || new RegExp(`(?:${inst.packRe})[^\\n]{0,20}?art(?:icle|\\.)\\s+${num.replace("-", "\\-")}(?![\\d-])`).test(corpus);
    if (!cited) add(mention, "constitutional article not among the sources supplied");
  };
  for (const m of t.matchAll(artRe)) checkArticle(m[1], m[2], m[0].trim());
  for (const m of t.matchAll(artRe2)) checkArticle(m[2], m[1], m[0].trim());

  // 3. Preamble of 1946 paragraphs
  for (const m of t.matchAll(/\b(?:paragraph|alinea|para\.?)\s+(\d+)\s+(?:of|du)\s+(?:the\s+)?(?:1946\s+)?(?:preamble|preambule)/g)) {
    if (!refIds.has(`P1946-al-${m[1]}`) && !new RegExp(`alinea\\s+${m[1]}\\b[^\\n]{0,40}preambule`).test(corpus)) add(m[0], "paragraph of the 1946 Preamble not among the sources supplied");
  }

  // 4. Statutes and codes: "loi n° 2010-1192", "Law No. 55-385", "article L. 6311-4 du code des transports"
  for (const m of t.matchAll(/\b(?:loi|law|ordonnance|ordinance|decret|decree)\s+(?:organique\s+)?(?:n°|no\.?|n o|number)\s*(\d{2,4}-\d{1,5})/g)) {
    if (!corpus.includes(m[1])) add(m[0], "statute not mentioned in the sources supplied");
  }
  for (const m of t.matchAll(/\barticles?\s+((?:[lrd]\.?\s*)?\d+(?:-\d+)+)\s+(?:du|of the|de la)\s+(?:code|french)/g)) {
    const num = m[1].replace(/^[lrd]\.?\s*/, "");
    if (!corpus.includes(num)) add(m[0], "code article not mentioned in the sources supplied");
  }

  // 5. Courts, treaties, EU law
  for (const e of EXTERNAL) {
    const hit = t.match(e.mention);
    if (hit && !e.inPack.some((p) => corpus.includes(p))) add(hit[0], `${e.label} ne fait pas partie des sources fournies`);
  }
  return out;
}
