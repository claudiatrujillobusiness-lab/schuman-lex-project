// Legal concept taxonomy used for retrieval (spec §7.2). These are research
// classifications that point the engine at candidate constitutional provisions
// — they are not legal tests and never decide anything on their own.

export type Concept = {
  id: string;
  label: string;
  category: string;
  /** Accent-folded, lowercase stems matched against the provision text. */
  keywords: string[];
  /** Candidate constitutional references (ids in constitutional_references). */
  refs: string[];
  /** Terms used to search Constitutional Council decisions. */
  decisionQuery: string[];
  /** Standard screening questions (spec §2.B). */
  questions: string[];
};

export const CATEGORIES = [
  "Fundamental freedoms", "Equality", "Justice", "Criminal law", "Privacy", "Property",
  "Parliament", "Government", "Social rights", "Environment", "Territorial organisation",
] as const;

export const CONCEPTS: Concept[] = [
  {
    id: "expression", label: "Freedom of expression and communication", category: "Fundamental freedoms",
    keywords: ["liberte d'expression", "liberte de communication", "communication au public", "en ligne", "reseau social", "reseaux sociaux", "plateforme", "contenu", "publication", "presse", "internet", "opinion", "diffusion"],
    refs: ["DDHC-art-11", "DDHC-art-4", "DDHC-art-10"],
    decisionQuery: ["libre communication des pensées", "liberté d'expression", "services de communication au public en ligne"],
    questions: [
      "Is the restriction on expression necessary, appropriate and proportionate to the objective pursued?",
      "Is the scope of the measure (content, services, territory, duration) defined precisely enough?",
      "Is there a less restrictive measure that would achieve the same objective?",
    ],
  },
  {
    id: "privacy", label: "Private life and personal data", category: "Privacy",
    keywords: ["donnees personnelles", "donnees a caractere personnel", "vie privee", "surveillance", "renseignement", "collecte", "conservation des donnees", "traitement automatise", "fichier", "videoprotection", "camera", "biometrique", "geolocalisation", "algorithm", "identite"],
    refs: ["DDHC-art-2", "DDHC-art-4", "DDHC-art-16"],
    decisionQuery: ["respect de la vie privée", "données à caractère personnel", "traitement algorithmique"],
    questions: [
      "Is the collection or retention of data limited in scope and duration?",
      "Are there adequate safeguards (access, security, independent oversight)?",
      "Is the interference with private life justified by a constitutional objective and proportionate?",
    ],
  },
  {
    id: "liberty", label: "Individual liberty and freedom of movement", category: "Fundamental freedoms",
    keywords: ["garde a vue", "retention", "detention", "privation de liberte", "assignation a residence", "perquisition", "controle d'identite", "interpellation", "aller et venir", "interdiction de paraitre", "etat d'urgence"],
    refs: ["DDHC-art-2", "DDHC-art-4", "C1958-art-66", "DDHC-art-7"],
    decisionQuery: ["liberté individuelle", "liberté d'aller et de venir", "état d'urgence"],
    questions: [
      "Does the measure amount to a deprivation of liberty requiring judicial authority under Article 66?",
      "Are the conditions, duration and renewals strictly framed?",
      "Is effective judicial review available?",
    ],
  },
  {
    id: "assembly", label: "Freedom of assembly and demonstration", category: "Fundamental freedoms",
    keywords: ["manifestation", "rassemblement", "attroupement", "reunion", "cortege", "voie publique", "espace public", "dissimul", "visage"],
    refs: ["DDHC-art-11", "DDHC-art-10", "DDHC-art-4", "DDHC-art-2"],
    decisionQuery: ["droit d'expression collective des idées et des opinions", "manifestation", "dissimulation du visage"],
    questions: [
      "Does the measure deter the collective expression of ideas and opinions?",
      "Is the offence defined precisely enough to avoid deterring lawful demonstrators?",
    ],
  },
  {
    id: "penal", label: "Legality and necessity of offences and penalties", category: "Criminal law",
    keywords: ["peine", "puni", "emprisonnement", "amende", "delit", "infraction", "contravention", "sanction", "code penal", "recidive", "circonstance aggravante"],
    refs: ["DDHC-art-8", "DDHC-art-7", "DDHC-art-9", "C1958-art-34"],
    decisionQuery: ["principe de légalité des délits et des peines", "nécessité des peines", "proportionnalité des peines"],
    questions: [
      "Is the offence defined in sufficiently clear and precise terms?",
      "Is the penalty manifestly disproportionate to the conduct targeted?",
      "Does it respect the presumption of innocence?",
    ],
  },
  {
    id: "justice", label: "Right to an effective remedy and fair procedure", category: "Justice",
    keywords: ["recours", "juge", "juridiction", "tribunal", "contentieux", "droits de la defense", "contradictoire", "autorite judiciaire", "juge administratif", "refere"],
    refs: ["DDHC-art-16", "C1958-art-66"],
    decisionQuery: ["droit à un recours juridictionnel effectif", "droits de la défense"],
    questions: [
      "Can affected persons challenge the measure before a judge in good time?",
      "Are the rights of the defence and the adversarial principle respected?",
    ],
  },
  {
    id: "equality", label: "Equality before the law", category: "Equality",
    keywords: ["egalite", "discrimination", "difference de traitement", "femmes et hommes", "origine", "sans distinction", "egal acces"],
    refs: ["DDHC-art-6", "DDHC-art-1", "C1958-art-1", "P1946-al-3"],
    decisionQuery: ["principe d'égalité devant la loi", "différence de traitement"],
    questions: [
      "Is any difference in treatment based on an objective difference in situation or justified by the general interest?",
      "Is the difference in treatment directly related to the purpose of the law?",
    ],
  },
  {
    id: "tax", label: "Taxation and public charges", category: "Equality",
    keywords: ["impot", "taxe", "accise", "contribution", "fiscal", "redevance", "charge pour l'etat", "compensee a due concurrence"],
    refs: ["DDHC-art-13", "DDHC-art-14", "C1958-art-34", "C1958-art-40"],
    decisionQuery: ["égalité devant les charges publiques", "article 40 de la Constitution"],
    questions: [
      "Is the tax assessed according to objective and rational criteria (Article 13 DDHC)?",
      "Has the financial admissibility rule of Article 40 been addressed (pledge/compensation)?",
    ],
  },
  {
    id: "property", label: "Property rights and freedom of enterprise", category: "Property",
    keywords: ["propriete", "expropriation", "nationalisation", "requisition", "liberte d'entreprendre", "entreprise", "exploitant", "concession", "commerce", "interdiction de creation", "extension"],
    refs: ["DDHC-art-17", "DDHC-art-2", "DDHC-art-4"],
    decisionQuery: ["droit de propriété", "liberté d'entreprendre"],
    questions: [
      "Does the measure deprive owners of property (Art. 17) or merely limit its exercise (Art. 2)?",
      "Is any restriction on freedom of enterprise justified by the general interest and proportionate?",
    ],
  },
  {
    id: "social", label: "Social rights (work, health, family, education)", category: "Social rights",
    keywords: ["travail", "emploi", "salarie", "greve", "syndic", "sante", "protection sociale", "retraite", "enseignement", "education", "famille", "enfant", "mineur", "aide sociale", "fratrie", "freres et soeurs", "logement"],
    refs: ["P1946-al-10", "P1946-al-11", "P1946-al-5", "P1946-al-13", "P1946-al-7"],
    decisionQuery: ["exigences constitutionnelles du Préambule de 1946", "intérêt supérieur de l'enfant", "vie familiale normale"],
    questions: [
      "Does the measure give effect to, or restrict, a social right recognised by the 1946 Preamble?",
      "How is the best interest of the child (where relevant) taken into account?",
    ],
  },
  {
    id: "environment", label: "Environmental rights and principles", category: "Environment",
    keywords: ["environnement", "climat", "biodiversite", "pollution", "dechet", "emission", "energie", "precaution", "aeroport", "aerien", "incendie", "eau", "sante environnementale", "megot"],
    refs: ["CE2004-art-1", "CE2004-art-2", "CE2004-art-3", "CE2004-art-5", "CE2004-art-6", "CE2004-art-7", "CE2004-preambule"],
    decisionQuery: ["Charte de l'environnement", "protection de l'environnement, patrimoine commun des êtres humains"],
    questions: [
      "Does the provision implement or conflict with the Charter for the Environment?",
      "Is the balance between environmental protection and other constitutional rights (e.g. freedom of enterprise) proportionate?",
      "Has public participation (Article 7) been provided for where required?",
    ],
  },
  {
    id: "competence", label: "Legislative competence and procedure", category: "Parliament",
    keywords: ["decret en conseil d'etat", "pouvoir reglementaire", "ordonnance", "habilit", "loi organique", "fixe par decret", "renvoi", "conditions d'application"],
    refs: ["C1958-art-34", "C1958-art-37", "C1958-art-38", "C1958-art-45"],
    decisionQuery: ["incompétence négative", "domaine de la loi"],
    questions: [
      "Does Parliament exercise its full competence (risk of 'incompétence négative'), or leave essential rules to regulations?",
      "Does each article have a link with the original text (Article 45, cavaliers législatifs)?",
    ],
  },
  {
    id: "elections", label: "Elections, mandates and democratic institutions", category: "Parliament",
    keywords: ["election", "electoral", "scrutin", "mandat electif", "mandats", "cumul des mandats", "elus", "prime majoritaire", "suffrage", "candidat"],
    refs: ["C1958-art-3", "C1958-art-24", "C1958-art-25", "C1958-art-72", "DDHC-art-6"],
    decisionQuery: ["pluralisme des courants d'idées et d'opinions", "sincérité du scrutin", "égalité devant le suffrage"],
    questions: [
      "Does the rule respect equality of suffrage and the pluralism of opinions?",
      "Does it fall within ordinary or organic law?",
    ],
  },
  {
    id: "territories", label: "Local authorities and overseas territories", category: "Territorial organisation",
    keywords: ["collectivite", "commune", "departement", "region", "outre-mer", "nouvelle-caledonie", "intercommunal", "metropole", "prefet"],
    refs: ["C1958-art-72", "C1958-art-72-2", "C1958-art-73", "C1958-art-74"],
    decisionQuery: ["libre administration des collectivités territoriales", "compensation financière"],
    questions: [
      "Does the measure respect the free administration of local authorities (Art. 72)?",
      "Are transfers of competences accompanied by financial compensation (Art. 72-2)?",
    ],
  },
  {
    id: "public_order", label: "Public order and security objectives", category: "Government",
    keywords: ["ordre public", "securite publique", "terroris", "ministre de l'interieur", "police administrative", "prevention des atteintes", "menace", "violences"],
    refs: ["DDHC-art-12", "DDHC-art-2", "DDHC-art-4", "C1958-art-36"],
    decisionQuery: ["sauvegarde de l'ordre public", "prévention des atteintes à l'ordre public"],
    questions: [
      "Which constitutional objective (e.g. safeguarding public order) justifies the measure?",
      "Has a balance been struck between that objective and the freedoms affected?",
    ],
  },
];

export const CONCEPT_BY_ID = Object.fromEntries(CONCEPTS.map((c) => [c.id, c]));

export const CLASSIFICATIONS = {
  compatible_on_evidence: { label: "Compatible on evidence reviewed", tone: "green" },
  potential_concern: { label: "Potential constitutional concern", tone: "amber" },
  significant_concern: { label: "Significant constitutional concern", tone: "red" },
  insufficient_information: { label: "Insufficient information", tone: "grey" },
} as const;
export type Classification = keyof typeof CLASSIFICATIONS;

export const RELATIONSHIPS = {
  direct_relevance: "Direct relevance",
  potential_restriction: "Potential restriction",
  possible_conflict: "Possible conflict",
  existing_interpretation: "Existing judicial interpretation",
  insufficient_information: "Insufficient information",
} as const;
export type Relationship = keyof typeof RELATIONSHIPS;

export const SEVERITY: Record<Classification, number> = {
  compatible_on_evidence: 0, insufficient_information: 1, potential_concern: 2, significant_concern: 3,
};

// Traffic-light verdict.
// green  = no conflict found on the points checked
// yellow = a possible conflict, or a ground not examined, that needs legal review
// red    = a conflict the Conseil constitutionnel has ruled on, or a clear conflict with the constitutional text
// grey   = cannot rule: the legal material supplied was insufficient (owner decision, 27 Dec 2026), or nothing analysed yet
export type Light = "green" | "yellow" | "red" | "grey";
export const LIGHT_OF: Record<Classification, Light> = {
  compatible_on_evidence: "green",
  insufficient_information: "grey",
  potential_concern: "yellow",
  significant_concern: "red",
};
export const LIGHT_LABEL: Record<Light, string> = { green: "Green", yellow: "Yellow", red: "Red", grey: "Not determined" };
// Grey ranks above green: an article we cannot rule on prevents a clean green light, but it is less alarming than a potential concern.
const LIGHT_RANK: Record<Light, number> = { green: 0, grey: 1, yellow: 2, red: 3 };

/**
 * Bill-level light: the worst light among its provisions' latest analyses.
 * A bill with any unanalysed provision is never green (the rest is unexamined).
 */
export function billLight(classes: (string | null | undefined)[]): { light: Light; analysed: number; total: number } {
  const total = classes.length;
  const lights = classes.filter((c): c is string => !!c && c in LIGHT_OF).map((c) => LIGHT_OF[c as Classification]);
  const analysed = lights.length;
  if (analysed === 0) return { light: "grey", analysed, total };
  let worst: Light = "green";
  for (const l of lights) if (LIGHT_RANK[l] > LIGHT_RANK[worst]) worst = l;
  if (analysed < total && worst === "green") worst = "yellow";
  return { light: worst, analysed, total };
}

export const ANALYSIS_STATUS: Record<string, { label: string; tone: string }> = {
  screened: { label: "AI-generated screening (no human approval)", tone: "blue" },
  human_review_required: { label: "Awaiting legal review", tone: "blue" },
  verification_failed: { label: "Verification failed – incomplete", tone: "red" },
  approved: { label: "Validated by legal adviser", tone: "green" },
  changes_required: { label: "Changes required", tone: "amber" },
  rejected: { label: "Rejected by reviewer", tone: "grey" },
};
