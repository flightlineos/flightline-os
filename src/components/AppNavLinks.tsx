"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import ZuluClock from "./ZuluClock";
import ProfileMenu from "./ProfileMenu";

/**
 * Top bar. Phones (< md): a solid bar at the top of the page that scrolls away with it, with a ☰ menu
 * for the pages. Desktop: pinned to the top (fixed, so it never drifts with overscroll), tabs inline.
 * Solid background everywhere, so content never shows through it. The layout reserves its height on desktop.
 */
export default function AppNavLinks({ links, roleLabel, name }: { links: { href: string; label: string }[]; roleLabel?: string; name?: string }) {
  const path = usePathname();
  // The tab you clicked lights up immediately, before the server has rendered the new page.
  const [clicked, setClicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { setClicked(null); setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); buttonRef.current?.focus(); } };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const current = clicked ?? path;
  const isActive = (href: string) => current === href || !!current?.startsWith(href + "/");
  const onNav = (href: string) => (e: React.MouseEvent) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) setClicked(href);
  };
  const currentLabel = links.find((l) => isActive(l.href))?.label;

  return (
    <header className="print:hidden relative z-40 flex h-12 items-stretch border-b border-line bg-canvas pl-3 pr-3 md:fixed md:inset-x-0 md:top-0">
      <Link href="/" aria-label="Flightline home" className="mr-3 flex shrink-0 items-center gap-2 pr-3 md:border-r md:border-line">
        <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500" />
        <span className="font-mono text-xs font-bold tracking-[0.18em] text-ink">FLIGHTLINE</span>
      </Link>

      {/* Desktop tabs */}
      <nav aria-label="Main" className="hidden min-w-0 flex-1 items-stretch gap-1 overflow-x-auto md:flex">
        {links.map((l) => {
          const active = isActive(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              onClick={onNav(l.href)}
              className={`relative inline-flex min-w-[48px] shrink-0 items-center whitespace-nowrap px-3 text-sm font-semibold transition-colors ${active ? "text-ink" : "text-ink-2 hover:text-ink"}`}
            >
              {l.label}
              <TabUnderline active={active} />
            </Link>
          );
        })}
      </nav>

      {/* Phone: which page you're on */}
      <div className="flex min-w-0 flex-1 items-center md:hidden">
        {currentLabel && <span className="truncate text-sm font-semibold text-ink-2">{currentLabel}</span>}
      </div>

      <div className="ml-2 flex shrink-0 items-center gap-1 md:gap-3">
        <div className="hidden md:block"><ZuluClock /></div>
        <ProfileMenu name={name || "Account"} roleLabel={roleLabel} />
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? "Close menu" : "Open menu"}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink-2 hover:text-ink md:hidden"
        >
          {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
        </button>
      </div>

      {open && (
        <div ref={menuRef} id="mobile-menu" className="absolute inset-x-0 top-full border-b border-line bg-canvas shadow-2xl shadow-black/60 md:hidden">
          <nav aria-label="Main" className="flex flex-col py-1">
            {links.map((l) => {
              const active = isActive(l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  onClick={(e) => { onNav(l.href)(e); setOpen(false); }}
                  className={`flex min-h-[48px] items-center border-l-2 px-4 text-base font-semibold ${active ? "border-emerald-500 bg-white/5 text-ink" : "border-transparent text-ink-2 hover:bg-white/5 hover:text-ink"}`}
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>
          <div className="border-t border-line px-4 py-2"><ZuluClock /></div>
        </div>
      )}
    </header>
  );
}

/** Active tab underline; pulses while the clicked page is still loading. */
function TabUnderline({ active }: { active: boolean }) {
  const { pending } = useLinkStatus();
  if (!active && !pending) return null;
  return <span aria-hidden className={`absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-emerald-500 ${pending ? "animate-pulse" : ""}`} />;
}
