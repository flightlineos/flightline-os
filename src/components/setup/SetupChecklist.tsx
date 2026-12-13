"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, ChevronDown, Circle, Rocket } from "lucide-react";
import type { SetupStep } from "@/lib/setup/steps";

/**
 * Admin onboarding: five steps, each ticked off from the school's real data. Hidden once all are done.
 * Collapsing is remembered on this device only.
 */
export default function SetupChecklist({ steps, schoolKey }: { steps: SetupStep[]; schoolKey: string }) {
  const storageKey = `flightline:setup-collapsed:${schoolKey}`;
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { setCollapsed(window.localStorage.getItem(storageKey) === "1"); }, [storageKey]);
  const toggle = () => setCollapsed((c) => { window.localStorage.setItem(storageKey, c ? "0" : "1"); return !c; });

  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done)!;

  return (
    <section aria-label="Setup checklist" className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 to-transparent p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-bold text-ink"><Rocket className="h-5 w-5 text-emerald-400" aria-hidden /> Get FlightLine ready</h2>
          <p className="mt-0.5 text-xs text-ink-3">{done} of {steps.length} done{collapsed ? ` · Next: ${next.title}` : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          {collapsed && (
            <Link href={next.href} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-sm font-semibold text-canvas hover:bg-emerald-400">{next.cta} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          )}
          <button type="button" onClick={toggle} aria-expanded={!collapsed} className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-ink-3 hover:text-ink">
            {collapsed ? "Show" : "Hide"} <ChevronDown className={`h-4 w-4 transition-transform ${collapsed ? "" : "rotate-180"}`} aria-hidden />
          </button>
        </div>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label="Setup progress">
        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      {!collapsed && (
        <ol className="mt-3 divide-y divide-line/70">
          {steps.map((s) => {
            const isNext = s.key === next.key;
            return (
              <li key={s.key} className="flex items-center gap-3 py-2.5">
                {s.done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" aria-label="Done" /> : <Circle className={`h-5 w-5 shrink-0 ${isNext ? "text-emerald-400" : "text-ink-3"}`} aria-label="Not done" />}
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-semibold ${s.done ? "text-ink-3 line-through decoration-ink-3/50" : "text-ink"}`}>{s.title}</p>
                  <p className="text-xs text-ink-3">{s.detail}</p>
                </div>
                {!s.done && (
                  <Link href={s.href} className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ${isNext ? "bg-emerald-500 text-canvas hover:bg-emerald-400" : "border border-line text-ink-2 hover:border-emerald-500 hover:text-ink"}`}>
                    {s.cta}{isNext && <ArrowRight className="h-4 w-4" aria-hidden />}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {!collapsed && (
        <p className="mt-2 border-t border-line/70 pt-3 text-xs text-ink-3">
          Rather we did it? <Link href="/setup-help" className="font-semibold text-emerald-300 hover:underline">Send us your student and fleet lists</Link> in any format and we&apos;ll set them up for you.
        </p>
      )}
    </section>
  );
}
