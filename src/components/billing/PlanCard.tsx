"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { switchPlan } from "@/lib/saas/plan-actions";
import { BASE_MAX_AIRCRAFT, PLANS, type PlanKey } from "@/lib/saas/plans";

/** Admin: the school's Flightline plan, with the switch between Flightline (up to 4 airplanes) and Pro. */
export default function PlanCard({ plan, aircraftCount }: { plan: PlanKey; aircraftCount: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = PLANS[plan];
  const other: PlanKey = plan === "pro" ? "starter" : "pro";
  const canSwitch = other === "pro" || aircraftCount <= BASE_MAX_AIRCRAFT;
  const fleet = `${aircraftCount} airplane${aircraftCount === 1 ? "" : "s"} in your fleet`;

  function go() {
    setError(null);
    start(async () => {
      const r = await switchPlan(other);
      if (!r.ok) { setError(r.message); return; }
      setConfirming(false);
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="plan-h" className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Your plan</p>
          <h2 id="plan-h" className="text-base font-bold text-ink">{current.name} · ${current.priceMonthly}/mo</h2>
          <p className="text-xs text-ink-3">
            {plan === "starter" ? `Up to ${BASE_MAX_AIRCRAFT} airplanes · ${fleet}` : `Unlimited airplanes · ${fleet}`}
          </p>
        </div>
        {canSwitch && !confirming && (
          <button type="button" onClick={() => setConfirming(true)} className="inline-flex min-h-[40px] items-center rounded-lg border border-line px-3 text-xs font-semibold text-ink-2 hover:text-ink">
            {other === "pro" ? `Move to ${PLANS.pro.name}` : `Switch to ${PLANS.starter.name} ($${PLANS.starter.priceMonthly}/mo)`}
          </button>
        )}
      </div>
      {confirming && (
        <div className="mt-3 rounded-lg border border-line bg-panel-2 p-3">
          <p className="text-sm text-ink-2">
            {other === "pro"
              ? `Move to ${PLANS.pro.name} at $${PLANS.pro.priceMonthly}/mo, with no limit on airplanes? Nothing else changes.`
              : `Switch to ${PLANS.starter.name} at $${PLANS.starter.priceMonthly}/mo? It covers up to ${BASE_MAX_AIRCRAFT} airplanes, and every feature stays the same.`}
            {" "}Your next bill is adjusted for the rest of this month. During a free trial, nothing is charged.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={go} disabled={pending} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-60">
              {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {other === "pro" ? `Move to ${PLANS.pro.name}` : `Switch to ${PLANS.starter.name}`}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={pending} className="inline-flex min-h-[40px] items-center rounded-lg border border-line px-4 text-sm font-semibold text-ink-2 hover:text-ink">Cancel</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
    </section>
  );
}
