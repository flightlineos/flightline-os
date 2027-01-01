"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, Loader2, Repeat } from "lucide-react";
import { startAutopay, turnOffAutopay } from "@/lib/payments/actions";
import type { AutopayInfo } from "@/lib/payments/autopay";

/** Student: save a card once and every flight is paid automatically after check-in. */
export default function AutoPay({ autopay, available }: { autopay: AutopayInfo; available: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"save" | "off" | null>(null);

  function save() {
    setError(null); setBusy("save");
    start(async () => {
      const r = await startAutopay();
      if (r.ok) window.location.assign(r.url);
      else { setError(r.message); setBusy(null); }
    });
  }
  function off() {
    if (!confirm(available ? "Turn off auto-pay? Your saved card will be removed and you'll pay for flights yourself." : "Remove your saved card?")) return;
    setError(null); setBusy("off");
    start(async () => {
      const r = await turnOffAutopay();
      if (!r.ok) setError(r.message);
      setBusy(null);
    });
  }

  const btn = "inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold disabled:opacity-60";
  return (
    <div className={`mt-3 rounded-xl border p-3 ${autopay.failed ? "border-amber-500/40 bg-amber-500/10" : "border-line bg-panel-2"}`}>
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3"><Repeat className="h-3.5 w-3.5" aria-hidden /> Auto-pay</p>
      {!available ? (
        <>
          <p className="mt-1 text-sm text-ink-2">Your school isn&apos;t using auto-pay right now, so nothing is charged automatically. Your {autopay.saved} is still saved.</p>
          <button type="button" onClick={off} disabled={pending} className={`${btn} mt-2 border border-line bg-panel text-ink hover:border-emerald-500`}>
            {busy === "off" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Remove card
          </button>
        </>
      ) : autopay.card ? (
        <>
          {autopay.failed ? (
            <p className="mt-1 flex items-start gap-1.5 text-sm text-amber-100"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Your {autopay.card} was declined on your last flight. Update your card to keep auto-pay on.</p>
          ) : (
            <p className="mt-1 text-sm text-ink-2"><strong className="text-ink">On</strong> · {autopay.card} is charged after each flight.</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={save} disabled={pending} className={`${btn} ${autopay.failed ? "bg-emerald-500 text-canvas hover:bg-emerald-400" : "border border-line bg-panel text-ink hover:border-emerald-500"}`}>
              {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{autopay.failed ? "Update card" : "Change card"}
            </button>
            <button type="button" onClick={off} disabled={pending} className={`${btn} text-ink-3 hover:text-ink`}>
              {busy === "off" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Turn off
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-2">Save a card once and each flight is paid automatically when it&apos;s checked in. No balance to remember.</p>
          <button type="button" onClick={save} disabled={pending} className={`${btn} mt-2 bg-emerald-500 text-canvas hover:bg-emerald-400`}>
            {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Turn on auto-pay
          </button>
        </>
      )}
      {error && <p role="alert" className="mt-1.5 text-xs text-red-300">{error}</p>}
    </div>
  );
}
