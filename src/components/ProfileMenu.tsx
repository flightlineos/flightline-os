"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, LogOut, UserRound } from "lucide-react";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Top-right account button: initials, then a menu with Profile & password and Sign out. */
export default function ProfileMenu({ name, roleLabel }: { name: string; roleLabel?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const item = "flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-semibold text-ink-2 hover:bg-white/5 hover:text-ink";
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full py-1 pl-1 pr-2 text-ink-2 hover:bg-white/5 hover:text-ink">
        <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/15 text-xs font-bold text-emerald-300">{initials(name)}</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-1.5 w-60 rounded-xl border border-line bg-panel p-1.5 shadow-2xl shadow-black/50">
          <div className="border-b border-line px-3 pb-2 pt-1.5">
            <p className="truncate text-sm font-bold text-ink">{name}</p>
            {roleLabel && <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-3">{roleLabel}</p>}
          </div>
          <div className="pt-1.5">
            <Link role="menuitem" href="/account" className={item}><UserRound className="h-4 w-4" aria-hidden /> Profile &amp; password</Link>
            <Link role="menuitem" href="/account#notifications" className={item}><Bell className="h-4 w-4" aria-hidden /> Notifications</Link>
            <form method="post" action="/api/auth/logout">
              <button role="menuitem" type="submit" className={item}><LogOut className="h-4 w-4" aria-hidden /> Sign out</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
