import Link from "next/link";
import type { ReactNode } from "react";
import { ANALYSIS_STATUS, CLASSIFICATIONS, LIGHT_LABEL, RELATIONSHIPS, type Light } from "@/lib/concepts";
import { t, type Lang } from "@/lib/lang";

const TONES: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  amber: "bg-amber-50 text-amber-900 ring-amber-600/25",
  red: "bg-red-50 text-red-800 ring-red-600/20",
  grey: "bg-slate-100 text-slate-700 ring-slate-500/20",
  blue: "bg-navy-50 text-navy-800 ring-navy-700/20",
  gold: "bg-gold-100 text-gold-600 ring-gold-500/30",
};

export function Badge({ tone = "grey", children, title }: { tone?: string; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone] ?? TONES.grey}`}>
      {children}
    </span>
  );
}

export function ClassificationBadge({ value, lang = "fr" }: { value: string | null | undefined; lang?: Lang }) {
  if (!value) return <Badge tone="grey">{t(lang, "Not analysed")}</Badge>;
  const c = CLASSIFICATIONS[value as keyof typeof CLASSIFICATIONS];
  return <Badge tone={c?.tone ?? "grey"}>{c ? t(lang, c.label) : value}</Badge>;
}

const LIGHT_TONE: Record<Light, string> = { green: "green", yellow: "amber", red: "red", grey: "grey" };
export function LightBadge({ light, detail, lang = "fr" }: { light: Light; detail?: string; lang?: Lang }) {
  return <Badge tone={LIGHT_TONE[light]}>{t(lang, LIGHT_LABEL[light])}{detail ? ` · ${detail}` : ""}</Badge>;
}

export function StatusBadge({ value, lang = "fr" }: { value: string | null | undefined; lang?: Lang }) {
  if (!value) return null;
  const s = ANALYSIS_STATUS[value];
  return <Badge tone={s?.tone ?? "grey"}>{s ? t(lang, s.label) : value}</Badge>;
}

export function RelationshipBadge({ value, lang = "fr" }: { value: string; lang?: Lang }) {
  const label = RELATIONSHIPS[value as keyof typeof RELATIONSHIPS];
  return <Badge tone="blue">{label ? t(lang, label) : value}</Badge>;
}

export function VerificationBadge({ value, lang = "fr" }: { value: string; lang?: Lang }) {
  if (value === "verified") return <Badge tone="green">✓ {t(lang, "Citations verified")}</Badge>;
  if (value === "partially_verified") return <Badge tone="amber">{t(lang, "Partially verified")}</Badge>;
  return <Badge tone="red">✗ {t(lang, "Unverified – excluded")}</Badge>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-slate-200/60 bg-white shadow-[0_1px_2px_rgba(16,41,77,0.03),0_16px_40px_-24px_rgba(16,41,77,0.14)] ${className}`}>{children}</section>;
}

export function CardHeader({ title, action, subtitle }: { title: ReactNode; action?: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100/80 px-6 py-4">
      <div>
        <h2 className="font-serif text-[22px] font-bold leading-snug tracking-tight text-navy-900">{title}</h2>
        {subtitle && <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ eyebrow, title, children, actions }: { eyebrow?: ReactNode; title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-3xl">
        {eyebrow && <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-gold-600">{eyebrow}</p>}
        <h1 className="font-serif text-[32px] font-bold leading-[1.15] text-navy-900 sm:text-[38px]">{title}</h1>
        {children && <div className="mt-3 max-w-3xl text-[15px] leading-relaxed text-slate-600">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Stat({ label, value, hint, href }: { label: string; value: ReactNode; hint: string; href?: string }) {
  const body = (
    <Card className="h-full p-4 transition hover:border-navy-700/30">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 font-serif text-3xl text-navy-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function ButtonLink({ href, children, variant = "secondary", external }: { href: string; children: ReactNode; variant?: "primary" | "secondary"; external?: boolean }) {
  const cls = variant === "primary"
    ? "bg-navy-900 text-white shadow-sm hover:bg-navy-800"
    : "border border-slate-300 bg-white text-navy-900 shadow-sm hover:border-navy-700/40 hover:bg-navy-50";
  return (
    <Link href={href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${cls}`}>
      {children}
    </Link>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-4 py-6 text-center text-sm text-slate-500">{children}</div>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <div className="animate-pulse rounded-lg border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-400">{label}</div>;
}

export function List({ items, empty = "—" }: { items: string[]; empty?: string }) {
  if (!items.length) return <p className="text-sm text-slate-400">{empty}</p>;
  return <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
}
