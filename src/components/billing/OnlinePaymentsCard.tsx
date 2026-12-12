"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, CreditCard, ExternalLink, Loader2 } from "lucide-react";
import { connectStripe } from "@/lib/payments/actions";
import type { PaymentsStatus } from "@/lib/payments/connect";

/** Billing page: connect the school's Stripe account so students can pay online. */
export default function OnlinePaymentsCard({ status, isAdmin, flash }: { status: PaymentsStatus; isAdmin: boolean; flash?: "return" | "refresh" }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!status.configured) return null;

  const go = () =>
    start(async () => {
      setError(null);
      const r = await connectStripe();
      if (r.ok) window.location.assign(r.url);
      else setError(r.message);
    });

  const btn = "inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-60";

  if (status.chargesEnabled) {
    return (
      <section id="online-payments" aria-label="Online payments" className="scroll-mt-16 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-bold text-emerald-200"><CheckCircle2 className="h-4 w-4" aria-hidden /> Online payments are on</h2>
          <p className="mt-0.5 text-sm text-ink-2">Students can pay their balance by card from their account. Payments go straight to your Stripe account and show up here automatically.</p>
        </div>
        <a href="https://dashboard.stripe.com/" target="_blank" rel="noreferrer" className={`${btn} border border-line bg-panel text-ink hover:bg-panel-2`}>
          Stripe dashboard <ExternalLink className="h-4 w-4" aria-hidden />
        </a>
      </section>
    );
  }

  const started = !!status.accountId;
  return (
    <section id="online-payments" aria-label="Online payments" className="scroll-mt-16 rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><CreditCard className="h-4 w-4 text-emerald-400" aria-hidden /> {started ? "Finish setting up online payments" : "Let students pay online"}</h2>
          <p className="mt-0.5 text-sm text-ink-2">
            {started
              ? flash === "return" && status.detailsSubmitted
                ? "Thanks. Stripe is reviewing your details; card payments turn on as soon as they approve them (usually minutes)."
                : "Stripe still needs a few details before you can take card payments."
              : "Connect a Stripe account and students can pay their balance or prepay by card. Money goes straight to your bank; Stripe's standard card fees apply. Already use Stripe? Sign in to connect it."}
          </p>
          {flash === "refresh" && <p className="mt-1 text-xs text-amber-200">That setup link expired. Continue below.</p>}
          {error && <p role="alert" className="mt-1 text-xs text-red-300">{error}</p>}
        </div>
        {isAdmin ? (
          <button type="button" onClick={go} disabled={pending} className={`${btn} bg-emerald-500 text-canvas hover:bg-emerald-400`}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {started ? "Continue Stripe setup" : "Set up with Stripe"}
          </button>
        ) : (
          <p className="text-xs text-ink-3">An admin can set this up.</p>
        )}
      </div>
    </section>
  );
}
