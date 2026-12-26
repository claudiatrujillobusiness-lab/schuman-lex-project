import type { Metadata } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-source-serif", display: "swap", weight: ["400", "600"], style: ["normal", "italic"] });
import { mistralConfigured } from "@/lib/analysis/mistral";
import { aiUsageToday } from "@/lib/analysis/quota";
import { isPublicDemo } from "@/lib/mode";
import { GuidedTour } from "@/components/tour";
import { SCOPE_LABEL } from "@/lib/scope-dates";
import { BRAND_TAGLINE } from "@/lib/lang";
import { currentLang } from "@/lib/lang-server";
import { Nav, NavLinks } from "@/components/nav";

export const metadata: Metadata = {
  title: { default: "Schuman Lex", template: "%s · Schuman Lex" },
  description: "Intelligence constitutionnelle parlementaire – prototype indépendant",
  // The public demo is for people given the link; keep it out of search engines.
  ...(isPublicDemo() ? { robots: { index: false, follow: false } } : {}),
};

async function SessionBar() {
  await connection();
  if (isPublicDemo()) return null;
  const ai = mistralConfigured();
  const aiUse = ai ? await aiUsageToday() : null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span title={ai ? "Raisonnement IA activé" : "Raisonnement IA non configuré"}
        className={`hidden rounded-full px-2.5 py-1 text-xs font-medium md:inline ${ai ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
        {ai ? `Moteur IA : Mistral · ${aiUse!.used}/${aiUse!.limit} aujourd’hui` : "Moteur IA désactivé – mode par règles"}
      </span>
    </div>
  );
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${inter.variable} ${serif.variable}`}>
      <body className="min-h-screen">
        <div>
          <div className="sticky top-0 z-30 no-print">
          <aside className="no-print bg-navy-900">
            <Link href="/" className="block px-6 pb-4 pt-5">
              <span className="block font-serif text-xl tracking-wide text-white">Schuman <span className="text-gold-500">Lex</span></span>
              <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.18em] text-navy-100/60">{BRAND_TAGLINE.fr}</span>
            </Link>
            {/* The public demo is a single page (the dashboard), so it has no navigation tabs. */}
            <Suspense fallback={<NavLinks />}>
              <Sidebar publicDemo={isPublicDemo()} />
            </Suspense>
          </aside>

            <div role="note" className="border-b border-gold-500/40 bg-gold-100 px-4 py-2 text-xs text-navy-900 sm:px-8">
              <p>
                <strong>Prototype indépendant.</strong> Schuman Lex n&apos;est affilié, approuvé ni produit ni par l&apos;Assemblée nationale ni par le Conseil constitutionnel.
                Il réutilise leurs données ouvertes publiques. Les analyses sont des outils d&apos;aide à l&apos;examen, et non des avis juridiques ni des prédictions de décision.
                Chaque analyse est générée par IA et publiée sans approbation humaine : elle est signalée comme telle.
              </p>
              <p className="mt-1">
                <strong>Périmètre :</strong> les analyses ne couvrent que les textes examinés et/ou modifiés à l&apos;Assemblée nationale {SCOPE_LABEL.fr}. Les textes antérieurs à cette date ne sont pas analysés.
              </p>
            </div>
            <div className="no-print flex items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 py-2.5 backdrop-blur sm:px-8">
              <p className="text-xs text-slate-500">
                <span className="mr-2 rounded bg-gold-100 px-1.5 py-0.5 font-semibold uppercase tracking-wide text-gold-600">Prototype</span>
                Textes officiels publics uniquement · aide au criblage, non un avis juridique
              </p>
              <Suspense fallback={<span className="text-xs text-slate-400">…</span>}>
                <SessionBar />
              </Suspense>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">{children}</main>
            <Suspense fallback={null}><GuidedTour /></Suspense>
          </div>
        </div>
      </body>
    </html>
  );
}

/** Reads the visitor's language: the switch, then the navigation in that language. */
async function Sidebar({ publicDemo }: { publicDemo: boolean }) {
  const lang = await currentLang();
  return (
    <>
      {!publicDemo && <Nav lang={lang} />}
    </>
  );
}
