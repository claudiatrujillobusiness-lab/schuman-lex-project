"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

// Interactive guided tour. It walks through a real analysis already stored in Schuman Lex
// (bill n° 2107, Article 1er) and moves the reader to each part of it, highlighting the
// element that the step explains. It runs no new AI analysis, so it costs nothing.
// The step is kept for the browser session; "seen" on this browser is a convenience only.

const SEEN_KEY = "schuman-lex-tour-seen";
const STEP_KEY = "schuman-lex-tour-step";

type Step = { href: string; target?: string; title: string; fr: string };

// Ids of the walked-through records (the 2107 bill and its Article 1er).
const DOSSIER = "/dossiers/6";
const ARTICLE = "/provisions/100";

const STEPS: Step[] = [
  {
    href: "/",
    target: "[aria-label='Constitutionality overview']",
    title: "Vue d'ensemble",
    fr: "Le tableau de bord rassemble les dossiers, la vue constitutionnelle et la recherche. Nous allons suivre une analyse réelle : la proposition de loi n° 2107 sur la protection des mineurs et les réseaux sociaux.",
  },
  {
    href: DOSSIER,
    target: "[data-tour='articles']",
    title: "Le dossier",
    fr: "Le dossier présente le texte, ses versions et chacun de ses articles, avec le résultat de son analyse. Nous ouvrons l'article 1er.",
  },
  {
    href: ARTICLE,
    target: "[data-tour='article']",
    title: "L'article 1er",
    fr: "Le texte officiel de l'article, avec sa version et sa source. C'est le texte que l'IA examine, et rien d'autre.",
  },
  {
    href: ARTICLE,
    target: "[data-tour='analysis']",
    title: "L'analyse",
    fr: "L'analyse donne le résultat (ici un « potentiel problème constitutionnel »), le moteur utilisé et sa date. Elle est générée par IA, et le site l'indique.",
  },
  {
    href: ARTICLE,
    target: "[data-tour='findings']",
    title: "Les constats et leurs sources",
    fr: "Chaque constat cite un passage du texte, de la Constitution ou d'une décision du Conseil constitutionnel. Les citations sont vérifiées mot pour mot : un constat qui ne passe pas cette vérification est exclu des conclusions.",
  },
  {
    href: ARTICLE,
    target: "[data-tour='review']",
    title: "Aucune approbation humaine",
    fr: "Aucune personne n'approuve l'analyse : elle est publiée directement et signalée comme produite par IA. Ce n'est pas un avis juridique ; seul le Conseil constitutionnel peut se prononcer sur la constitutionnalité.",
  },
  {
    href: DOSSIER,
    target: "[data-tour='eu']",
    title: "Le contrôle européen",
    fr: "Le dossier relie la proposition au texte européen de même objet : la procédure du KIDS Act. Son statut vient de l'API du Parlement européen, consultée à la demande. Le rapprochement n'est pas automatique : il s'agit d'une indication choisie à la main, pour le même sujet, et à confirmer par un juriste.",
  },
  {
    href: "/reports/6",
    title: "Le rapport",
    fr: "Un rapport imprimable (PDF) ou un export CSV présente les analyses du dossier, avec leurs sources. Fin de la visite.",
  },
];

const samePath = (href: string, pathname: string) => href.split("#")[0] === pathname;

function readStep(): number | null {
  try { const v = sessionStorage.getItem(STEP_KEY); return v === null ? null : Number(v); } catch { return null; }
}
function writeStep(n: number | null) {
  try { if (n === null) sessionStorage.removeItem(STEP_KEY); else sessionStorage.setItem(STEP_KEY, String(n)); } catch { /* storage blocked */ }
}
function markSeen() {
  try { localStorage.setItem(SEEN_KEY, "1"); } catch { /* storage blocked: the offer reappears next visit */ }
}
function wasSeen(): boolean {
  try { return localStorage.getItem(SEEN_KEY) !== null; } catch { return false; }
}

// step: -1 = the offer on a first visit; null = closed; 0..n-1 = a step of the tour.
export function GuidedTour() {
  const router = useRouter();
  const pathname = usePathname();
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    const stored = readStep();
    if (stored !== null) setStep(stored);
    else if (!wasSeen()) setStep(-1);
  }, []);

  // Highlight the element of the current step, once its page is shown.
  useEffect(() => {
    if (step === null || step < 0 || step >= STEPS.length) return;
    const s = STEPS[step];
    if (!samePath(s.href, pathname)) return;
    const hash = s.href.split("#")[1];
    if (hash) document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" });
    const el = s.target ? document.querySelector<HTMLElement>(s.target) : null;
    if (el) {
      el.classList.add("tour-highlight");
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    return () => { el?.classList.remove("tour-highlight"); };
  }, [step, pathname]);

  const go = (n: number) => {
    writeStep(n);
    setStep(n);
    if (n >= 0 && n < STEPS.length && !samePath(STEPS[n].href, pathname)) router.push(STEPS[n].href);
  };
  const finish = () => {
    writeStep(null);
    markSeen();
    setStep(null);
  };
  const start = () => go(0);

  if (step === null) {
    return (
      <button type="button" onClick={start}
        className="fixed bottom-4 right-4 z-40 rounded-full bg-navy-900 px-4 py-2 text-xs font-medium text-white shadow-lg hover:bg-navy-800 no-print">
        Visite guidée
      </button>
    );
  }

  if (step === -1) {
    return (
      <div role="dialog" aria-label="Visite guidée"
        className="fixed bottom-4 right-4 z-50 w-[min(26rem,calc(100vw-2rem))] rounded-lg border border-gold-500/50 bg-white p-5 shadow-2xl no-print">
        <button type="button" onClick={finish} aria-label="Fermer la visite guidée"
          className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full text-lg leading-none text-slate-400 transition hover:bg-navy-50 hover:text-navy-900">×</button>
        <h2 className="font-serif text-lg font-bold text-navy-900">Visite guidée</h2>
        <p lang="fr" className="mt-2 text-sm text-slate-700">Suivez une analyse réelle, étape par étape. Aucune nouvelle analyse n&apos;est lancée.</p>
                <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={finish} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-navy-900 hover:bg-navy-50">Passer</button>
          <button type="button" onClick={start} className="rounded-md bg-navy-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-navy-800">Commencer</button>
        </div>
      </div>
    );
  }

  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  const onPage = samePath(s.href, pathname);

  return (
    <div role="dialog" aria-modal="false" aria-label="Visite guidée"
      className="fixed bottom-4 right-4 z-50 w-[min(26rem,calc(100vw-2rem))] rounded-lg border border-gold-500/50 bg-white p-5 shadow-2xl no-print">
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-gold-600">
        <span>Étape {step + 1} / {STEPS.length}</span>
        <button type="button" onClick={finish} aria-label="Fermer la visite guidée"
          className="flex h-6 w-6 items-center justify-center rounded-full text-base leading-none text-slate-400 transition hover:bg-navy-50 hover:text-navy-900">×</button>
      </div>
      <h2 className="mt-2 font-serif text-lg font-bold text-navy-900">
        {s.title}
      </h2>
      <p lang="fr" className="mt-2 text-sm text-slate-700">{s.fr}</p>
      <div className="mt-4 flex items-center justify-between gap-2">
        {!onPage ? (
          <Link href={s.href} className="text-xs font-medium text-navy-800 underline-offset-2 hover:underline">Aller à la page →</Link>
        ) : <span />}
        <div className="flex gap-2">
          {step > 0 && (
            <button type="button" onClick={() => go(step - 1)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-navy-900 hover:bg-navy-50">
              Retour
            </button>
          )}
          <button type="button" onClick={() => (last ? finish() : go(step + 1))}
            className="rounded-md bg-navy-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-navy-800">
            {last ? "Terminer" : "Suivant"}
          </button>
        </div>
      </div>
    </div>
  );
}
