"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Map as MapIcon } from "lucide-react";
import LocalWeatherMap from "./LocalWeatherMap";

const KEY = "flightline:radar-map";

/**
 * The weather card (children) with the radar map beside it. The map is folded behind a button unless
 * `openOnDesktop` and the screen is wide; each person's open/closed choice is remembered on this device.
 */
export default function WeatherSection({ schoolIcao, openOnDesktop = false, children }: { schoolIcao?: string; openOnDesktop?: boolean; children: React.ReactNode }) {
  // null until mounted: the server can't know the screen size, so desktop gets a same-size placeholder (no jump).
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    const saved = window.localStorage.getItem(KEY);
    setOpen(saved === "open" ? true : saved === "closed" ? false : openOnDesktop && window.matchMedia("(min-width: 1024px)").matches);
  }, [openOnDesktop]);
  const toggle = () => setOpen((o) => { window.localStorage.setItem(KEY, o ? "closed" : "open"); return !o; });

  const sideBySide = open === true || (open === null && openOnDesktop);
  return (
    <div className="space-y-2">
      <div className={`grid grid-cols-1 gap-3 ${sideBySide ? "lg:grid-cols-12" : ""}`}>
        {open === true && <div className="lg:col-span-5"><LocalWeatherMap schoolIcao={schoolIcao} /></div>}
        {open === null && openOnDesktop && <div aria-hidden className="hidden h-56 rounded-2xl border border-line/60 bg-panel/40 lg:col-span-5 lg:block" />}
        <div className={sideBySide ? "lg:col-span-7" : ""}>{children}</div>
      </div>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={!!open}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-2 text-xs font-semibold text-ink-3 hover:text-ink"
      >
        <MapIcon className="h-4 w-4 text-emerald-400" aria-hidden />
        {open ? "Hide radar map" : "Show radar map"}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
    </div>
  );
}
