"use client";

import { useEffect, useState } from "react";
import { LightLegendItems } from "@/components/legend";
import { t, type Lang } from "@/lib/lang";

// Floating "How to read the lights" box, styled like the guided-tour box: fixed to the
// screen, closed with ×. The dismissal lasts for the browser session only.
const KEY = "schuman-lex-legend-closed";

export function FloatingLegend({ lang }: { lang: Lang }) {
  const [ready, setReady] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    try { setClosed(sessionStorage.getItem(KEY) === "1"); } catch { /* storage blocked */ }
    setReady(true);
  }, []);

  const close = () => {
    try { sessionStorage.setItem(KEY, "1"); } catch { /* storage blocked */ }
    setClosed(true);
  };

  if (!ready || closed) return null;
  return (
    <div role="note" aria-label={t(lang, "How to read the lights")}
      className="fixed bottom-4 left-4 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-lg border border-gold-500/50 bg-white p-5 shadow-2xl no-print">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold-600">{t(lang, "How to read the lights")}</p>
        <button type="button" onClick={close} aria-label="Fermer la légende"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-base leading-none text-slate-400 transition hover:bg-navy-50 hover:text-navy-900">
          ×
        </button>
      </div>
      <div className="mt-2.5">
        <LightLegendItems lang={lang} />
      </div>
    </div>
  );
}
