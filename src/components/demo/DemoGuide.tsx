"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ChevronDown, Circle, Compass, PartyPopper } from "lucide-react";
import { GUIDE_STEPS, type GuideStep } from "@/lib/demo/guide";
import type { GuideState } from "@/lib/demo/guide-load";

type Role = "admin" | "dispatcher" | "cfi" | "student";

const STEPS: Record<GuideStep, { title: string; body: string }> = {
  checkin: { title: "Check in a flight", body: "Enter the Hobbs and watch the bill, receipt and maintenance hours take care of themselves." },
  notes: { title: "Send lesson notes", body: "Right after check-in: tap what was covered and what's next. 30 seconds, straight to the student's phone." },
  ground: { title: "Ground an airplane", body: "Report a squawk as Grounding and watch the airplane lock on the board." },
  student: { title: "See the student's phone", body: "Their bill, lesson notes and checkride progress, all in one place." },
  instructor: { title: "See the instructor's day", body: "\"Last time\" notes before every lesson, and lessons in their own calendar." },
};

const OPEN_KEY = "flightline:demo-guide-open";

/** Floating checklist on every demo page: five things to try, ticked off as the visitor actually does them. */
export default function DemoGuide({ role, initial }: { role: Role; initial: GuideState }) {
  const [done, setDone] = useState<Set<GuideStep>>(() => new Set(initial.steps));
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const sent = useRef(new Set<GuideStep>(initial.steps));

  const mark = useCallback((step: GuideStep) => {
    setDone((cur) => (cur.has(step) ? cur : new Set(cur).add(step)));
    if (sent.current.has(step)) return;
    sent.current.add(step);
    setToast(STEPS[step].title);
    fetch("/api/demo/progress", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step }) }).catch(() => {});
  }, []);

  useEffect(() => {
    try { setOpen(window.localStorage.getItem(OPEN_KEY) !== "0"); } catch { setOpen(true); }
    const onStep = (e: Event) => { const s = (e as CustomEvent).detail; if ((GUIDE_STEPS as readonly string[]).includes(s)) mark(s as GuideStep); };
    window.addEventListener("flightline:demo-step", onStep);
    return () => window.removeEventListener("flightline:demo-step", onStep);
  }, [mark]);

  // Looking at the student or instructor view counts as seeing it.
  useEffect(() => {
    if (role === "student") mark("student");
    if (role === "cfi") mark("instructor");
  }, [role, mark]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const toggle = (v: boolean) => { setOpen(v); try { window.localStorage.setItem(OPEN_KEY, v ? "1" : "0"); } catch {} };
  const count = GUIDE_STEPS.filter((s) => done.has(s)).length;
  const next = GUIDE_STEPS.find((s) => !done.has(s)) ?? null;
  const staff = role !== "student";
  const flightUrl = initial.checkin ? `/dispatch?date=${initial.checkin.date}&checkin=${initial.checkin.id}` : "/dispatch";

  /** The button that takes the visitor to the right place for a step (switching view first if needed). */
  function Go({ step }: { step: GuideStep }) {
    const cls = "mt-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-sm font-bold text-canvas hover:bg-emerald-400";
    const sw = (r: "admin" | "cfi" | "student", to: string, label: string) => (
      <form action="/api/demo/switch" method="post" onSubmit={() => toggle(false)}>
        <input type="hidden" name="role" value={r} /><input type="hidden" name="next" value={to} />
        <button type="submit" className={cls}>{label} <ArrowRight className="h-4 w-4" aria-hidden /></button>
      </form>
    );
    if (step === "checkin" || step === "notes") return staff ? <a href={flightUrl} onClick={() => toggle(false)} className={cls}>{step === "checkin" ? "Open a flight to check in" : "Open the flight"} <ArrowRight className="h-4 w-4" aria-hidden /></a> : sw("admin", flightUrl, "Switch to Owner and open a flight");
    if (step === "ground") return staff ? <a href="/squawks" onClick={() => toggle(false)} className={cls}>Go to Squawks <ArrowRight className="h-4 w-4" aria-hidden /></a> : sw("admin", "/squawks", "Switch to Owner and go to Squawks");
    if (step === "student") return sw("student", "/", "View as Student");
    return sw("cfi", "/dispatch", "View as Instructor");
  }

  if (!open) {
    return (
      <div className="fixed bottom-3 left-3 z-40 flex flex-col items-start gap-2 md:group-has-[[data-nav]]/shell:left-20 xl:group-has-[[data-nav=full]]/shell:left-60 print:hidden">
        {toast && <p role="status" className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-sm font-bold text-canvas shadow-lg"><CheckCircle2 className="h-4 w-4" aria-hidden /> {toast} · {count} of 5{next ? ` · Next: ${STEPS[next].title}` : ""}</p>}
        <button type="button" onClick={() => toggle(true)} className="flex min-h-[44px] items-center gap-2 rounded-full border border-amber-300/50 bg-canvas/95 px-4 text-sm font-bold text-ink shadow-xl backdrop-blur">
          <Compass className="h-4 w-4 text-amber-300" aria-hidden /> {count === 5 ? "Demo guide · 5 of 5" : `Demo guide · ${count} of 5`}
        </button>
      </div>
    );
  }

  return (
    <aside aria-label="Demo guide" className="fixed inset-x-3 bottom-3 z-40 max-h-[75dvh] overflow-y-auto rounded-2xl border border-amber-300/40 bg-canvas/95 p-4 shadow-2xl backdrop-blur sm:inset-x-auto sm:left-4 sm:w-[23rem] md:group-has-[[data-nav]]/shell:left-20 xl:group-has-[[data-nav=full]]/shell:left-60 print:hidden">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300"><Compass className="h-3.5 w-3.5" aria-hidden /> Demo guide</p>
          <p className="mt-0.5 text-base font-extrabold text-ink">{count === 5 ? "That's the core of Flightline" : "Try these 5 things"}</p>
        </div>
        <button type="button" onClick={() => toggle(false)} aria-label="Minimize the demo guide" className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-3 hover:bg-panel hover:text-ink"><ChevronDown className="h-5 w-5" aria-hidden /></button>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-panel-2"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(count / 5) * 100}%` }} /></div>

      {count === 5 ? (
        <div className="mt-3">
          <p className="flex items-start gap-2 text-sm text-ink-2"><PartyPopper className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden /> Automatic billing, lesson notes, safety locks, and the student and instructor apps. There's plenty more to explore, so keep clicking around, or start your trial and set up your own school.</p>
          <Link href="/trial/start" className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-base font-extrabold text-canvas hover:bg-emerald-400">Start my 30-day free trial <ArrowRight className="h-5 w-5" aria-hidden /></Link>
          <p className="mt-1.5 text-center text-xs text-ink-3">Free for 30 days. Cancel anytime online.</p>
        </div>
      ) : (
        <ol className="mt-3 space-y-1">
          {GUIDE_STEPS.map((s) => {
            const isDone = done.has(s);
            const isNext = s === next;
            return (
              <li key={s} className={`rounded-xl p-2 ${isNext ? "bg-panel" : ""}`}>
                <p className={`flex items-center gap-2 text-sm font-semibold ${isDone ? "text-ink-3 line-through" : "text-ink"}`}>
                  {isDone ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" aria-label="Done" /> : <Circle className="h-5 w-5 shrink-0 text-ink-3" aria-hidden />}
                  {STEPS[s].title}
                </p>
                {isNext && (
                  <div className="pl-7">
                    <p className="text-sm text-ink-2">{STEPS[s].body}</p>
                    <Go step={s} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {count > 0 && count < 5 && (
        <Link href="/trial/start" className="mt-2 block text-center text-sm font-semibold text-emerald-400 hover:underline">Seen enough? Start your free trial →</Link>
      )}
      {toast && <p role="status" className="sr-only">{toast} done</p>}
    </aside>
  );
}
