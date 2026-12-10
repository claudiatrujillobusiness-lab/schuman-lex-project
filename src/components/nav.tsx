"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LATER_LABEL, NAV_LABELS, type Lang } from "@/lib/lang";

const ITEMS = [
  { href: "/", label: "Dashboard", match: (p: string) => p === "/" },
  { href: "/search", label: "Search", match: (p: string) => p.startsWith("/search") },
  { href: "/review", label: "Constitutional review", match: (p: string) => p.startsWith("/review") },
  { href: "/constitution", label: "Constitutional reference", match: (p: string) => p.startsWith("/constitution") || p.startsWith("/jurisprudence") },
  { href: "/compare", label: "Version comparison", match: (p: string) => p.startsWith("/compare") },
  { href: "/reports", label: "Reports", match: (p: string) => p.startsWith("/reports") },
];


/** Reads the URL, so it must render inside <Suspense> (Cache Components). */
export function Nav({ publicDemo = false, lang = "fr" }: { publicDemo?: boolean; lang?: Lang }) {
  return <NavLinks path={usePathname()} publicDemo={publicDemo} lang={lang} />;
}

/** Static fallback / shell: same links, no active highlight. */
/** Tabs hidden on the public live demo. The features stay in the application; only the tab is removed. */
const DEMO_HIDDEN = new Set(["/review", "/compare", "/reports", "/constitution", "/search"]);

export function NavLinks({ path = "", publicDemo = false, lang = "fr" }: { path?: string; publicDemo?: boolean; lang?: Lang }) {
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 text-sm">
      {ITEMS.filter((i) => !(publicDemo && DEMO_HIDDEN.has(i.href))).map((i) => {
        const active = !!path && i.match(path);
        return (
          <Link key={i.href} href={i.href}
            className={`whitespace-nowrap rounded-md px-3 py-2 transition ${active ? "bg-white/10 font-medium text-white shadow-[inset_2px_0_0_var(--color-gold-500)]" : "text-navy-100/75 hover:bg-white/5 hover:text-white"}`}>
            {NAV_LABELS[lang][i.href] ?? i.label}
          </Link>
        );
      })}
      <div className="mt-4 hidden border-t border-white/10 px-3 pt-4">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-500/80">{LATER_LABEL[lang].heading}</p>
        {LATER_LABEL[lang].items.map((l) => <p key={l} className="py-1 text-xs text-navy-100/40">{l}</p>)}
      </div>
    </nav>
  );
}
