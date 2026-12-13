"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, CreditCard, Mail, Plane } from "lucide-react";
import { estimateCharges, money, type AircraftRates, type InstructorRates } from "@/lib/billing/pricing";
import { CURSOR_HIDDEN, FakeCursor, pointAt, useAutoplay, usePrefersReducedMotion, type CursorState } from "./autoplay";

// Sample school setup. The math is the app's real pricing code (the same rules the database bills with).
const AIRCRAFT: AircraftRates = { tail: "N172SP", hourlyRateCents: 16500, billingBasis: "hobbs", fuelBilling: "wet", fuelPriceCentsPerGal: null };
const CFI: InstructorRates = { name: "Sarah K.", flightRateCents: 6000, groundRateCents: 5000 };
const HOBBS_OUT = 2184.3;
const HOBBS_IN = { dual: "2185.7", solo: "2185.5" } as const;

type Stage = "ready" | "charged" | "emailed" | "paid";

/**
 * Hero animation: a flight checks itself in on a loop (alternating dual and solo) and the bill, the
 * receipt and the payment appear. Hands-off; clicking anywhere opens the live demo. The card keeps the
 * same size in every state, so the page never moves.
 */
export default function DemoCheckIn() {
  const reduced = usePrefersReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const refs = { dual: useRef<HTMLDivElement>(null), solo: useRef<HTMLDivElement>(null), hobbs: useRef<HTMLDivElement>(null), button: useRef<HTMLDivElement>(null) };
  const [type, setType] = useState<"dual" | "solo">("dual");
  const [hobbsIn, setHobbsIn] = useState("");
  const [focused, setFocused] = useState(false);
  const [pressing, setPressing] = useState(false);
  const [stage, setStage] = useState<Stage>("ready");
  const [cursor, setCursor] = useState<CursorState>(CURSOR_HIDDEN);
  const loop = useRef(0);

  useAutoplay(box, reduced ? null : async (wait) => {
    const t: "dual" | "solo" = loop.current++ % 2 === 0 ? "dual" : "solo";
    const go = async (el: HTMLElement | null, ms = 800) => { if (box.current && el) setCursor((c) => ({ ...c, ...pointAt(box.current!, el), shown: true })); await wait(ms); };
    const click = async () => { setCursor((c) => ({ ...c, pressed: true })); await wait(220); setCursor((c) => ({ ...c, pressed: false })); };

    setStage("ready"); setType("dual"); setHobbsIn(""); setFocused(false);
    setCursor((c) => ({ ...c, shown: false }));
    await wait(1100);
    if (box.current) { const b = box.current.getBoundingClientRect(); setCursor({ x: b.width * 0.82, y: b.height * 0.95, pressed: false, shown: true }); }
    await wait(500);
    if (t === "solo") { await go(refs.solo.current); await click(); setType("solo"); await wait(450); }
    await go(refs.hobbs.current); await click(); setFocused(true);
    for (let i = 1; i <= HOBBS_IN[t].length; i++) { setHobbsIn(HOBBS_IN[t].slice(0, i)); await wait(120); }
    await wait(350);
    await go(refs.button.current); setFocused(false);
    setPressing(true); await click(); setPressing(false);
    setStage("charged"); setCursor((c) => ({ ...c, shown: false }));
    await wait(1000); setStage("emailed");
    await wait(1300); setStage("paid");
    await wait(4200);
  }, [reduced]);

  // Reduced motion: the finished dual flight, still.
  const shownType = reduced ? "dual" : type;
  const shownHobbs = reduced ? HOBBS_IN.dual : hobbsIn;
  const shownStage: Stage = reduced ? "paid" : stage;
  const delta = Math.round((Number(shownHobbs) - HOBBS_OUT) * 10) / 10;
  const finalDelta = Math.round((Number(HOBBS_IN[shownType]) - HOBBS_OUT) * 10) / 10;
  const bill = estimateCharges({ flightType: shownType, aircraft: AIRCRAFT, hobbsDelta: finalDelta, tachDelta: null, instructor: CFI, cfiMinutes: null, scheduledMinutes: 120 });
  const done = shownStage !== "ready";
  const step = (on: boolean, icon: React.ReactNode, text: React.ReactNode) => (
    <li className={`flex items-center gap-2 text-sm transition-all duration-500 ${on ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"}`}>{icon}<span>{text}</span></li>
  );

  return (
    <Link href="/demo" aria-label="Watch a flight check in and bill itself. Open the live demo to try it yourself."
      className="group block rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400">
      <div ref={box} className="liquid-glass relative overflow-hidden rounded-2xl p-4 text-left transition group-hover:ring-2 group-hover:ring-emerald-500/50 sm:p-5">
        <div inert className="select-none">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Live · Checking in a flight
            </p>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-3 group-hover:text-emerald-300">Try it yourself <ArrowRight className="h-3.5 w-3.5" /></span>
          </div>

          <div className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-panel/70 p-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400"><Plane className="h-5 w-5" /></span>
            <div className="min-w-0 text-sm">
              <p className="truncate font-semibold text-ink">Jamie R. · {AIRCRAFT.tail} · {shownType === "dual" ? `Dual with ${CFI.name}` : "Solo"}</p>
              <p className="truncate text-xs text-ink-3">Hobbs out {HOBBS_OUT.toFixed(1)} · $165/hr wet{shownType === "dual" ? " · instructor $60/hr" : ""}</p>
            </div>
          </div>

          {/* Both states share one grid cell, so the card is always as tall as the taller one. */}
          <div className="mt-3 grid">
            <div className={`col-start-1 row-start-1 space-y-3 transition-opacity duration-300 ${done ? "invisible opacity-0" : "opacity-100"}`}>
              <div className="flex gap-2">
                {(["dual", "solo"] as const).map((t) => (
                  <div key={t} ref={refs[t]} className={`flex-1 rounded-lg border px-3 py-2 text-center text-sm font-semibold capitalize transition-colors ${shownType === t ? "border-emerald-500 bg-emerald-500/15 text-emerald-200" : "border-line bg-panel text-ink-2"}`}>{t}</div>
                ))}
              </div>
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Hobbs in</span>
                <div ref={refs.hobbs} className={`mt-1 flex h-12 w-full items-center rounded-lg border bg-panel px-3 font-mono text-lg tabular-nums text-ink transition-colors ${focused ? "border-emerald-500" : "border-line"}`}>
                  {shownHobbs || <span className="text-ink-3">{HOBBS_OUT.toFixed(1)}</span>}
                  {focused && <span className="ml-0.5 h-5 w-px animate-pulse bg-emerald-300" />}
                </div>
              </div>
              <div ref={refs.button} className={`flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 font-bold text-slate-950 transition-transform ${pressing ? "scale-[0.98] bg-emerald-400" : ""}`}>
                <CheckCircle2 className="h-5 w-5" /> Check in {delta > 0 && delta <= 12 ? `(${delta.toFixed(1)} hr)` : ""}
              </div>
            </div>

            <div className={`col-start-1 row-start-1 space-y-3 transition-opacity duration-300 ${done ? "opacity-100" : "invisible opacity-0"}`}>
              <div className="rounded-xl border border-line bg-panel/70 p-3">
                <ul className="min-h-[46px] space-y-1.5 text-sm">
                  {bill.lines.map((l) => (
                    <li key={l.key} className="flex justify-between gap-3"><span className="truncate text-ink-2">{l.description}</span><span className="font-mono tabular-nums text-ink">{money(l.amountCents)}</span></li>
                  ))}
                </ul>
                <p className="mt-2 flex justify-between border-t border-line pt-2 font-bold text-ink"><span>Charged to Jamie&apos;s account</span><span className="font-mono tabular-nums">{money(bill.totalCents)}</span></p>
              </div>
              <ul className="space-y-1.5">
                {step(done, <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />, <>Billed automatically. Nobody typed an invoice.</>)}
                {step(shownStage === "emailed" || shownStage === "paid", <Mail className="h-4 w-4 shrink-0 text-emerald-400" />, <>Itemized receipt emailed to Jamie</>)}
                {step(shownStage === "paid", <CreditCard className="h-4 w-4 shrink-0 text-emerald-400" />, <>Jamie paid {money(bill.totalCents)} by card from their phone. Balance <strong className="font-mono">$0.00</strong></>)}
              </ul>
              <p className={`text-xs text-ink-3 transition-opacity duration-500 ${shownStage === "paid" ? "opacity-100" : "opacity-0"}`}>The money lands in your Stripe account. Your front desk did nothing.</p>
            </div>
          </div>
        </div>
        <FakeCursor {...cursor} />
      </div>
    </Link>
  );
}
