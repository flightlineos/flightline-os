"use client";

import { useState } from "react";
import type { WeekBar } from "@/lib/dashboard/summary";

const usd = (c: number) => (c < 0 ? "-" : "") + "$" + Math.round(Math.abs(c) / 100).toLocaleString("en-US");
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const axis = (c: number) => (c >= 100_000 ? `$${(c / 100_000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k` : `$${Math.round(c / 100)}`);

/** A round number at or above the tallest bar that splits into four even gridlines. */
function niceTop(max: number): number {
  const step = Math.max(max, 10_000) / 4, pow = 10 ** Math.floor(Math.log10(step));
  return ([1, 2, 2.5, 5, 10].find((m) => m * pow >= step) ?? 10) * pow * 4;
}

/** Billed and collected for each of the last 8 weeks. Hover, tap or tab to a week for its exact amounts. */
export default function MoneyChart({ weeks, active }: { weeks: WeekBar[]; /** Homepage animation only: the week to point at. */ active?: number | null }) {
  const [hover, setOn] = useState<number | null>(null);
  const on = active ?? hover;
  const top = niceTop(Math.max(0, ...weeks.flatMap((w) => [w.billedCents, w.collectedCents])));
  const h = (c: number) => `${(Math.max(0, c) / top) * 100}%`;
  return (
    <figure className="flex h-full flex-col">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="text-base font-bold text-ink">Billed and collected by week</span>
        <span className="flex gap-4 text-xs font-semibold text-ink-2">
          <span className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-blue-500" />Billed</span>
          <span className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />Collected</span>
        </span>
      </figcaption>
      <div className="mt-4 flex min-h-56 flex-1 gap-2">
        <div aria-hidden className="relative w-10 shrink-0 pb-6 text-right font-mono text-[11px] tabular-nums text-ink-3">
          <div className="relative h-full">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="absolute right-0 translate-y-1/2" style={{ bottom: `${i * 25}%` }}>{axis((top / 4) * i)}</span>)}</div>
        </div>
        <div className="relative min-w-0 flex-1 pb-6">
          <div className="relative h-full">
            {[0, 1, 2, 3, 4].map((i) => <div key={i} aria-hidden className={`absolute inset-x-0 border-t ${i ? "border-white/[0.06]" : "border-white/20"}`} style={{ bottom: `${i * 25}%` }} />)}
            <div className="absolute inset-0 flex">
              {weeks.map((w, i) => (
                <button key={w.to} type="button" data-week={i} onMouseEnter={() => setOn(i)} onMouseLeave={() => setOn(null)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} onClick={() => setOn(i)}
                  aria-label={`${day(w.from)} to ${day(w.to)}: billed ${usd(w.billedCents)}, collected ${usd(w.collectedCents)}`}
                  className={`relative flex h-full flex-1 items-end justify-center gap-0.5 rounded-t-md ${on === i ? "bg-white/[0.05]" : ""}`}>
                  <span className="w-[30%] max-w-6 rounded-t bg-blue-500" style={{ height: h(w.billedCents) }} />
                  <span className="w-[30%] max-w-6 rounded-t bg-emerald-400" style={{ height: h(w.collectedCents) }} />
                  <span aria-hidden className={`absolute top-full mt-1.5 whitespace-nowrap text-[11px] text-ink-3 ${(weeks.length - 1 - i) % 2 ? "hidden sm:block" : ""}`}>{day(w.to)}</span>
                </button>
              ))}
            </div>
            {on !== null && (
              <div aria-hidden className="pointer-events-none absolute -top-1 z-10 w-40 rounded-lg border border-line bg-canvas p-2.5 text-xs shadow-xl"
                style={on < weeks.length / 2 ? { left: `${((on + 1) / weeks.length) * 100}%` } : { right: `${((weeks.length - on) / weeks.length) * 100}%` }}>
                <p className="font-semibold text-ink">{day(weeks[on].from)} to {day(weeks[on].to)}</p>
                <p className="mt-1 flex justify-between text-ink-2">Billed <span className="font-mono font-semibold tabular-nums text-ink">{usd(weeks[on].billedCents)}</span></p>
                <p className="flex justify-between text-ink-2">Collected <span className="font-mono font-semibold tabular-nums text-ink">{usd(weeks[on].collectedCents)}</span></p>
              </div>
            )}
          </div>
        </div>
      </div>
    </figure>
  );
}
