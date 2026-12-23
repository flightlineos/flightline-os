"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpCircle, Loader2, Plus, X } from "lucide-react";
import { addAircraft } from "@/lib/fleet/actions";
import { switchPlan } from "@/lib/saas/plan-actions";
import { PLANS } from "@/lib/saas/plans";

const field = "h-11 w-full rounded-lg border border-line bg-panel-2 px-3 font-mono text-sm tabular-nums text-ink focus:border-emerald-500 focus:outline-none";
const lbl = "mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-3";
const num = (v: string) => (v.trim() === "" ? null : Number(v));

/** "Add aircraft" button that expands into a short form. Opens on its own when the fleet is empty. */
export default function AddAircraftForm({ startOpen = false }: { startOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  // The 5th airplane on Flightline: the aircraft waiting for the admin to confirm the move to Pro.
  const [needsPro, setNeedsPro] = useState<{ input: { tailNumber: string }; form: HTMLFormElement } | null>(null);
  const [pending, start] = useTransition();
  const tailRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (open) tailRef.current?.focus(); }, [open]);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const form = e.currentTarget;
    const s = (k: string) => String(f.get(k) ?? "");
    const input = {
      tailNumber: s("tail"),
      makeModel: s("makeModel").trim() || null,
      isForHire: f.get("forHire") === "on",
      currentHobbs: num(s("hobbs")) ?? 0,
      currentTach: num(s("tach")) ?? 0,
      next100hrTach: num(s("next100")),
      annualDueDate: s("annual") || null,
    };
    setError(null);
    setNeedsPro(null);
    start(async () => {
      const res = await addAircraft(input);
      if (!res.ok) {
        if (res.code === "PLAN_LIMIT") { setNeedsPro({ input, form }); return; }
        setError(res.message);
        return;
      }
      done(input.tailNumber, form);
    });
  }

  function done(tail: string, form: HTMLFormElement) {
    setAdded(tail.trim().toUpperCase());
    form.reset();
    tailRef.current?.focus();
    router.refresh();
  }

  function moveToProAndAdd() {
    if (!needsPro) return;
    const { input, form } = needsPro;
    setError(null);
    start(async () => {
      const up = await switchPlan("pro");
      if (!up.ok) { setNeedsPro(null); setError(up.message); return; }
      const res = await addAircraft(input);
      setNeedsPro(null);
      if (!res.ok) { setError(res.message); router.refresh(); return; }
      done(input.tailNumber, form);
    });
  }

  if (!open) {
    return (
      <button type="button" onClick={() => { setOpen(true); setAdded(null); }} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-canvas hover:bg-emerald-400">
        <Plus className="h-4 w-4" aria-hidden /> Add aircraft
      </button>
    );
  }

  return (
    <form onSubmit={submit} aria-label="Add aircraft" className="w-full rounded-xl border border-emerald-500/30 bg-panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-bold text-ink">Add an aircraft</h2>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="inline-flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/5"><X className="h-5 w-5" aria-hidden /></button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div><label htmlFor="ac-tail" className={lbl}>Tail number *</label><input ref={tailRef} id="ac-tail" name="tail" required placeholder="N172FL" autoCapitalize="characters" className={`${field} uppercase`} /></div>
        <div><label htmlFor="ac-model" className={lbl}>Make / model</label><input id="ac-model" name="makeModel" placeholder="Cessna 172S" className={field} /></div>
        <label className="flex items-end gap-2 pb-3 text-sm text-ink-2"><input type="checkbox" name="forHire" defaultChecked className="h-5 w-5 accent-emerald-500" /> Available for rental / instruction</label>
        <div><label htmlFor="ac-hobbs" className={lbl}>Current Hobbs</label><input id="ac-hobbs" name="hobbs" inputMode="decimal" type="number" step="0.1" min="0" placeholder="0.0" className={field} /></div>
        <div><label htmlFor="ac-tach" className={lbl}>Current Tach</label><input id="ac-tach" name="tach" inputMode="decimal" type="number" step="0.1" min="0" placeholder="0.0" className={field} /></div>
        <div><label htmlFor="ac-100" className={lbl}>Next 100-hr at Tach</label><input id="ac-100" name="next100" inputMode="decimal" type="number" step="0.1" min="0" placeholder="Optional" className={field} /></div>
        <div><label htmlFor="ac-annual" className={lbl}>Annual due</label><input id="ac-annual" name="annual" type="date" className={field} /></div>
      </div>
      <p className="mt-2 text-xs text-ink-3">You can add ELT and transponder dates on the aircraft's card after saving.</p>
      {needsPro && (
        <div role="alertdialog" aria-labelledby="pro-h" aria-describedby="pro-d" className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4">
          <p id="pro-h" className="flex items-center gap-2 text-sm font-bold text-ink"><ArrowUpCircle className="h-4 w-4 text-amber-300" aria-hidden /> This is your 5th airplane</p>
          <p id="pro-d" className="mt-1 text-sm text-ink-2">{PLANS.starter.name} covers up to 4 airplanes. Adding {needsPro.input.tailNumber.trim().toUpperCase()} moves your school to {PLANS.pro.name} at ${PLANS.pro.priceMonthly}/mo, with no limit on airplanes. Nothing else changes, and if you&apos;re still in your free trial, nothing is charged until it ends.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={moveToProAndAdd} disabled={pending} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-60">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Move to {PLANS.pro.name} and add it
            </button>
            <button type="button" onClick={() => setNeedsPro(null)} disabled={pending} className="inline-flex min-h-[44px] items-center rounded-lg border border-line px-4 text-sm font-semibold text-ink-2 hover:text-ink">Not now</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
      {added && !error && !needsPro && <p role="status" className="mt-3 rounded-lg bg-emerald-500/10 p-3 text-sm font-medium text-emerald-300">{added} added. Add another, or close this form.</p>}
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={pending} className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-60">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} Save aircraft
        </button>
      </div>
    </form>
  );
}
