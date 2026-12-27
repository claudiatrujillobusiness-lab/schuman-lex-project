import { Card, CardHeader, PageHeader } from "@/components/ui";
import { currentLang } from "@/lib/lang-server";

export const metadata = { title: "Méthode" };

const STEPS = [
  {
    n: 1,
    title: "Collecte des textes officiels",
    body: "Les textes proviennent exclusivement des données ouvertes publiques de l'Assemblée nationale et du Sénat (via Tricoteuses). Une synchronisation quotidienne importe les nouveaux textes et nouvelles versions. Les textes collés manuellement sont marqués « non officiels » et ne sortent jamais dans la démonstration publique.",
  },
  {
    n: 2,
    title: "Découpage et triage des articles",
    body: "Chaque texte est découpé en articles (provisions). Un score de triage repère les articles qui engagent des droits ou des règles constitutionnels, pour concentrer l'analyse là où l'enjeu est réel. Chaque article est ensuite analysé individuellement et indépendamment : aucune analyse antérieure n'entre dans le contexte d'une nouvelle analyse, ce qui évite tout biais de chaîne.",
  },
  {
    n: 3,
    title: "Constitution du dossier juridique",
    body: "Pour chaque article, une recherche sémantique sélectionne dans le corpus statique (Constitution, Déclaration de 1789, Charte de l'environnement, décisions du Conseil constitutionnel) les passages pertinents. Ces passages forment le « pack » : c'est le seul matériau que le moteur d'analyse peut citer, et il est archivé avec l'analyse pour permettre la vérification.",
  },
  {
    n: 4,
    title: "Comparaison avec le bloc de constitutionnalité",
    body: "L'analyse suit deux dimensions : quelle règle constitutionnelle s'applique, et quelle est sa relation avec l'article (lien direct, restriction potentielle, conflit possible, interprétation existante). Les deux sens sont toujours argumentés : une restriction d'un droit peut être conforme si elle poursuit un objectif constitutionnel et est nécessaire, adaptée et proportionnée.",
  },
  {
    n: 5,
    title: "Contrôles avant publication",
    body: "Chaque citation est vérifiée mot pour mot dans les sources fournies ; toute mention d'une source hors dossier est détectée et le constat correspondant est écarté. Si les contrôles ne passent pas, l'analyse est rétrogradée « information insuffisante » plutôt que publiée sans garantie. Les résultats sont des étiquettes de criblage, jamais des conclusions juridiques : la relecture humaine reste l'étape décisive.",
  },
  {
    n: 6,
    title: "Raccordement européen (EUR-Lex)",
    body: "Pour les textes concernés, Schuman Lex relie l'article aux procédures législatives de l'UE (via l'API ouverte du Parlement européen) et aux instruments publiés sur EUR-Lex (liens CELEX directs). Les comparaisons citent les textes européens dans leur langue originale, sans traduction, pour ne rien déformer ; les commentaires éditoriaux restent en français.",
  },
];

export default async function MethodePage() {
  const lang = await currentLang();
  return (
    <div>
      <PageHeader eyebrow="Transparence" title="Méthode">Comment Schuman Lex collecte, compare et analyse les textes — en six étapes.</PageHeader>
      <div className="grid gap-4 lg:grid-cols-2">
        {STEPS.map((s) => (
          <Card key={s.n}>
            <CardHeader
              title={<span className="flex items-baseline gap-2"><span className="text-sm font-semibold text-gold-600">{s.n}.</span>{s.title}</span>}
            />
            <p className="px-5 py-4 text-sm leading-relaxed text-slate-600">{s.body}</p>
          </Card>
        ))}
      </div>
      <p className="mt-6 text-xs text-slate-500">
        Prototype indépendant — aide au criblage, non un avis juridique. {lang === "fr" ? "Les analyses sont signalées comme générées par IA et publiées sans approbation humaine." : null}
      </p>
    </div>
  );
}
