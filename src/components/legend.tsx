import type { Light } from "@/lib/concepts";
import { t, type Lang } from "@/lib/lang";

/** Thin accent bar on top of each law box, matching its traffic light. */
export const LIGHT_ACCENT: Record<Light, string> = {
  green: "bg-emerald-600",
  yellow: "bg-gold-500",
  red: "bg-red-600",
  grey: "bg-slate-300",
};

/** The four rules of the traffic lights, as a compact list (shared by the floating legend). */
export function LightLegendItems({ lang }: { lang: Lang }) {
  const items: { dot: string; title: string; text: string }[] = [
    {
      dot: LIGHT_ACCENT.green,
      title: t(lang, "Green — compatible"),
      text: t(lang, "Every analysed article is compatible with the Constitution on the evidence reviewed."),
    },
    {
      dot: LIGHT_ACCENT.yellow,
      title: t(lang, "Yellow — vigilance"),
      text: t(lang, "At least one potential concern; or all compatible but some articles remain unanalysed."),
    },
    {
      dot: LIGHT_ACCENT.red,
      title: t(lang, "Red — alert"),
      text: t(lang, "At least one significant constitutional concern was identified."),
    },
    {
      dot: LIGHT_ACCENT.grey,
      title: t(lang, "Grey — not determined"),
      text: t(lang, "Insufficient information to rule on at least one analysed article, or no article analysed yet."),
    },
  ];
  return (
    <ul className="space-y-2.5">
      {items.map((it) => (
        <li key={it.title} className="flex items-start gap-2 text-xs leading-snug">
          <span aria-hidden className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${it.dot}`} />
          <span className="text-slate-600">
            <strong className="font-semibold text-navy-900">{it.title}</strong>{" — "}{it.text}
          </span>
        </li>
      ))}
    </ul>
  );
}
