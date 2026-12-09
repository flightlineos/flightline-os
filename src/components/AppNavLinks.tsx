"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import ZuluClock from "./ZuluClock";

/**
 * Compact EFB-style top bar: brand, tab links with an active underline, UTC clock, role tag. 48 px tall = 48 px touch targets.
 * Fixed (not sticky) so it never drifts with phone overscroll or address-bar resizing; the layout reserves its height.
 */
export default function AppNavLinks({ links, roleLabel }: { links: { href: string; label: string }[]; roleLabel?: string }) {
  const path = usePathname();
  // The tab you clicked lights up immediately, before the server has rendered the new page.
  const [clicked, setClicked] = useState<string | null>(null);
  useEffect(() => setClicked(null), [path]);
  const current = clicked ?? path;
  return (
    <header className="liquid-glass print:hidden fixed inset-x-0 top-0 z-40 flex h-12 items-stretch border-x-0 border-t-0 border-b border-white/15 bg-canvas/80 pl-3 pr-3">
      <Link href="/" aria-label="FlightLine home" className="mr-3 flex shrink-0 items-center gap-2 pr-3 sm:border-r sm:border-line">
        <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500" />
        <span className="hidden font-mono text-xs font-bold tracking-[0.18em] text-ink sm:inline">FLIGHTLINE</span>
      </Link>
      <nav aria-label="Main" className="flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto">
        {links.map((l) => {
          const active = current === l.href || current?.startsWith(l.href + "/");
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) setClicked(l.href);
              }}
              className={`relative inline-flex min-w-[48px] items-center whitespace-nowrap px-3 text-sm font-semibold transition-colors ${active ? "text-ink" : "text-ink-2 hover:text-ink"}`}
            >
              {l.label}
              <TabUnderline active={!!active} />
            </Link>
          );
        })}
      </nav>
      <div className="ml-2 flex shrink-0 items-center gap-3">
        <ZuluClock />
        {roleLabel && <span className="hidden rounded border border-line px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-2 sm:inline">{roleLabel}</span>}
        <Link href="/account/password" className="hidden min-h-[36px] items-center whitespace-nowrap rounded px-2 text-xs font-semibold text-ink-3 hover:text-ink sm:inline-flex">
          Password
        </Link>
        <form method="post" action="/api/auth/logout">
          <button type="submit" className="inline-flex min-h-[36px] items-center whitespace-nowrap rounded px-2 text-xs font-semibold text-ink-3 hover:text-ink">
            Sign out
          </button>
        </form>
      </div>
    </header>
  );
}

/** Active tab underline; pulses while the clicked page is still loading. */
function TabUnderline({ active }: { active: boolean }) {
  const { pending } = useLinkStatus();
  if (!active && !pending) return null;
  return <span aria-hidden className={`absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-emerald-500 ${pending ? "animate-pulse" : ""}`} />;
}
