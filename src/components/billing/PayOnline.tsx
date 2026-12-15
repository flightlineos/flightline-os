"use client";

import { useState, useTransition } from "react";
import { CreditCard, Loader2, Lock } from "lucide-react";
import { payMyBalance } from "@/lib/payments/actions";
import { parentPay } from "@/lib/parents/actions";
import { money, parseDollars } from "@/lib/billing/pricing";

/** Student: pay the balance (or prepay any amount) by card on Stripe's hosted checkout page. */
/** With parentToken, a parent pays from their private link (no sign-in). */
export default function PayOnline({ balanceCents, parentToken }: { balanceCents: number; parentToken?: string }) {
  const owes = balanceCents > 0;
  const [amount, setAmount] = useState(owes ? (balanceCents / 100).toFixed(2) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function pay(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseDollars(amount);
    if (cents === "invalid" || !cents) return setError("Enter an amount like 150 or 150.00");
    setError(null);
    start(async () => {
      const r = parentToken ? await parentPay({ token: parentToken, amountCents: cents }) : await payMyBalance({ amountCents: cents });
      if (r.ok) window.location.assign(r.url);
      else setError(r.fieldErrors?.amountCents?.[0] ?? r.message);
    });
  }

  return (
    <form onSubmit={pay} className="mt-3 rounded-xl border border-line bg-panel-2 p-3">
      <label htmlFor="pay-amount" className="block text-[11px] font-semibold uppercase tracking-wide text-ink-3">{owes ? "Pay by card" : "Add funds by card"}</label>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center font-mono text-ink-3">$</span>
          <input id="pay-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00"
            className="h-11 w-36 rounded-lg border border-line bg-panel pl-7 pr-2 font-mono text-base tabular-nums text-ink focus:border-emerald-500 focus:outline-none" />
        </div>
        <button type="submit" disabled={pending} className="inline-flex h-11 items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-canvas hover:bg-emerald-400 disabled:opacity-60">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CreditCard className="h-4 w-4" aria-hidden />} {owes && parseDollars(amount) === balanceCents ? `Pay ${money(balanceCents)}` : "Pay"}
        </button>
      </div>
      {error && <p role="alert" className="mt-1.5 text-xs text-red-300">{error}</p>}
      <p className="mt-1.5 flex items-center gap-1 text-[11px] text-ink-3"><Lock className="h-3 w-3" aria-hidden /> Secure checkout by Stripe. Your card details never touch FlightLine.</p>
    </form>
  );
}
