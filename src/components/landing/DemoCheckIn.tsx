"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Mail, Plane, RotateCcw } from "lucide-react";
import { estimateCharges, money, type AircraftRates, type InstructorRates } from "@/lib/billing/pricing";

// Sample school setup. The math is the app's real pricing code (the same rules the database bills with).
const AIRCRAFT: AircraftRates = { tail: "N172SP", hourlyRateCents: 16500, billingBasis: "hobbs", fuelBilling: "wet", fuelPriceCentsPerGal: null };
const CFI: InstructorRates = { name: "Sarah K.", flightRateCents: 6000, groundRateCents: 5000 };
const HOBBS_OUT = 2184.3;

type Stage = "ready" | "charged" | "emailed" | "paid";

/** "Try it" widget: enter the Hobbs, check in, and watch the flight bill, email and get paid. */
export default function DemoCheckIn() {
  const [type, setType] = useState<"dual" | "solo">("dual");
  const [hobbsIn, setHobbsIn] = useState("2185.7");
  const [stage, setStage] = useState<Stage>("ready");
  const [error, setError] = useState("");

  const delta = Math.round((Number(hobbsIn) - HOBBS_OUT) * 10) / 10;
  const bill = estimateCharges({ flightType: type, aircraft: AIRCRAFT, hobbsDelta: delta > 0 ? delta : null, tachDelta: null, instructor: CFI, cfiMinutes: null, scheduledMinutes: 120 });

  useEffect(() => {
    if (stage === "charged") { const t = setTimeout(() => setStage("emailed"), 900); return () => clearTimeout(t); }
    if (stage === "emailed") { const t = setTimeout(() => setStage("paid"), 1300); return () => clearTimeout(t); }
  }, [stage]);

  function checkIn(e: React.FormEvent) {
    e.preventDefault();
    if (!Number.isFinite(Number(hobbsIn)) || delta <= 0 || delta > 12) return setError(`Enter a Hobbs reading after ${HOBBS_OUT.toFixed(1)}`);
    setError("");
    setStage("charged");
  }

  const done = stage !== "ready";
  const step = (on: boolean, icon: React.ReactNode, text: React.ReactNode) => (
    <li className={`flex items-center gap-2 text-sm transition-all duration-500 ${on ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"}`}>{icon}<span>{text}</span></li>
  );

  return (
    <div className="liquid-glass rounded-2xl p-4 text-left sm:p-5" aria-label="Try a check-in">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-400">Try it · Check in a flight</p>
        {done && <button type="button" onClick={() => { setStage("ready"); }} className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink"><RotateCcw className="h-3.5 w-3.5" aria-hidden /> Again</button>}
      </div>

      <div className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-panel/70 p-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400"><Plane className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-ink">Jamie R. · {AIRCRAFT.tail} · {type === "dual" ? `Dual with ${CFI.name}` : "Solo"}</p>
          <p className="text-xs text-ink-3">Hobbs out {HOBBS_OUT.toFixed(1)} · $165/hr wet{type === "dual" ? " · instructor $60/hr" : ""}</p>
        </div>
      </div>

      {!done ? (
        <form onSubmit={checkIn} className="mt-3 space-y-3">
          <div className="flex gap-2" role="radiogroup" aria-label="Flight type">
            {(["dual", "solo"] as const).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={type === t} onClick={() => setType(t)}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-semibold capitalize ${type === t ? "border-emerald-500 bg-emerald-500/15 text-emerald-200" : "border-line bg-panel text-ink-2"}`}>{t}</button>
            ))}
          </div>
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Hobbs in</span>
            <input inputMode="decimal" value={hobbsIn} onChange={(e) => setHobbsIn(e.target.value)} aria-label="Hobbs in"
              className="mt-1 h-12 w-full rounded-lg border border-line bg-panel px-3 font-mono text-lg tabular-nums text-ink focus:border-emerald-500 focus:outline-none" />
          </label>
          {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
          <button type="submit" className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 font-bold text-slate-950 hover:bg-emerald-400">
            <CheckCircle2 className="h-5 w-5" aria-hidden /> Check in {delta > 0 && delta <= 12 ? `(${delta.toFixed(1)} hr)` : ""}
          </button>
        </form>
      ) : (
        <div className="mt-3 space-y-3" role="status" aria-live="polite">
          <div className="rounded-xl border border-line bg-panel/70 p-3">
            <ul className="space-y-1.5 text-sm">
              {bill.lines.map((l) => (
                <li key={l.key} className="flex justify-between gap-3"><span className="text-ink-2">{l.description}</span><span className="font-mono tabular-nums text-ink">{money(l.amountCents)}</span></li>
              ))}
            </ul>
            <p className="mt-2 flex justify-between border-t border-line pt-2 font-bold text-ink"><span>Charged to Jamie&apos;s account</span><span className="font-mono tabular-nums">{money(bill.totalCents)}</span></p>
          </div>
          <ul className="space-y-1.5">
            {step(true, <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden />, <>Billed automatically. Nobody typed an invoice.</>)}
            {step(stage === "emailed" || stage === "paid", <Mail className="h-4 w-4 text-emerald-400" aria-hidden />, <>Itemized receipt emailed to Jamie</>)}
            {step(stage === "paid", <CreditCard className="h-4 w-4 text-emerald-400" aria-hidden />, <>Jamie paid {money(bill.totalCents)} by card from their phone. Balance <strong className="font-mono">$0.00</strong></>)}
          </ul>
          <p className={`text-xs text-ink-3 transition-opacity duration-500 ${stage === "paid" ? "opacity-100" : "opacity-0"}`}>The money lands in your Stripe account. Your front desk did nothing.</p>
        </div>
      )}
    </div>
  );
}
