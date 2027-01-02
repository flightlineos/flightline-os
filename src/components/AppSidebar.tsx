"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarDays, GraduationCap, LayoutDashboard, PanelLeftClose, PanelLeftOpen, Plane, TriangleAlert, Users, Wallet, type LucideIcon } from "lucide-react";
import ProfileMenu from "./ProfileMenu";
import ZuluClock from "./ZuluClock";

const ICON: Record<string, LucideIcon> = {
  "/dashboard": LayoutDashboard, "/dispatch": CalendarDays, "/maintenance": Plane, "/team": Users, "/training": GraduationCap, "/billing": Wallet, "/squawks": TriangleAlert,
};

/** Remembers a collapsed sidebar. A cookie, so the server draws the right width and the page never jumps. */
export const NAV_COOKIE = "fl_nav";

/**
 * The admin's menu on tablets and computers (phones keep the top bar). Icons only on tablets; on wide
 * screens icons with names, unless collapsed. The layout reads data-nav to leave room for it.
 */
export default function AppSidebar({ links, roleLabel, name, startMini }: { links: { href: string; label: string }[]; roleLabel: string; name: string; startMini: boolean }) {
  const path = usePathname();
  const [clicked, setClicked] = useState<string | null>(null); // lights up at once, before the page has loaded
  const [mini, setMini] = useState(startMini);
  useEffect(() => setClicked(null), [path]);
  const current = clicked ?? path;
  const toggle = () => {
    document.cookie = `${NAV_COOKIE}=${mini ? "full" : "mini"}; path=/; max-age=31536000; samesite=lax`;
    setMini(!mini);
  };
  const words = mini ? "sr-only" : "sr-only xl:not-sr-only";
  const row = `flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-semibold ${mini ? "justify-center" : "justify-center xl:justify-start"}`;

  return (
    <aside data-nav={mini ? "mini" : "full"} className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-canvas md:flex print:hidden ${mini ? "w-16" : "w-16 xl:w-56"}`}>
      <Link href="/dashboard" aria-label="Flightline home" className={`flex h-14 shrink-0 items-center gap-2 px-5 ${mini ? "justify-center" : "justify-center xl:justify-start"}`}>
        <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm bg-emerald-500" />
        <span className={`font-mono text-xs font-bold tracking-[0.18em] text-ink ${words}`}>FLIGHTLINE</span>
      </Link>
      <nav aria-label="Main" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 py-2">
        {links.map((l) => {
          const active = current === l.href || !!current?.startsWith(l.href + "/");
          return (
            <Link key={l.href} href={l.href} title={l.label} aria-current={active ? "page" : undefined}
              onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) setClicked(l.href); }}
              className={`${row} ${active ? "bg-white/10 text-ink" : "text-ink-2 hover:bg-white/5 hover:text-ink"}`}>
              <LinkIcon icon={ICON[l.href] ?? Plane} active={active} />
              <span className={words}>{l.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="shrink-0 space-y-1 border-t border-line p-2">
        <div className={`min-h-8 items-center justify-between pl-3 ${mini ? "hidden" : "hidden xl:flex"}`}><span className="text-xs text-ink-3">UTC</span><span className="pr-3"><ZuluClock /></span></div>
        <button type="button" onClick={toggle} aria-expanded={!mini} title={mini ? "Expand menu" : "Collapse menu"} className={`${row} hidden! w-full text-ink-3 hover:bg-white/5 hover:text-ink xl:flex!`}>
          {mini ? <PanelLeftOpen className="h-5 w-5 shrink-0" aria-hidden /> : <PanelLeftClose className="h-5 w-5 shrink-0" aria-hidden />}
          <span className={words}>{mini ? "Expand menu" : "Collapse menu"}</span>
        </button>
        <ProfileMenu name={name} roleLabel={roleLabel} sidebar={mini ? "mini" : "full"} />
      </div>
    </aside>
  );
}

/** Pulses while the page you clicked is still loading. */
function LinkIcon({ icon: Icon, active }: { icon: LucideIcon; active: boolean }) {
  const { pending } = useLinkStatus();
  return <Icon className={`h-5 w-5 shrink-0 ${active ? "text-emerald-400" : ""} ${pending ? "animate-pulse" : ""}`} aria-hidden />;
}
