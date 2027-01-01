"use client";

import { useState, useTransition } from "react";
import { Repeat } from "lucide-react";
import { setAllowAutopay } from "@/lib/school/actions";

/** Admin setting: whether students may turn on auto-pay. Off by default; the school decides how it gets paid. */
export default function AutopaySettingCard({ allowed, paymentsOn }: { allowed: boolean; paymentsOn: boolean }) {
  const [on, setOn] = useState(allowed);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function toggle() {
    const next = !on;
    setError(null);
    setOn(next);
    start(async () => {
      const r = await setAllowAutopay({ allow: next });
      if (!r.ok) { setOn(!next); setError(r.message); }
    });
  }

  return (
    <section id="auto-pay" aria-label="Auto-pay" className="scroll-mt-16 rounded-xl border border-line bg-panel p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="autopay-label" className="flex items-center gap-2 text-sm font-bold text-ink"><Repeat className="h-4 w-4 text-emerald-400" aria-hidden /> Let students turn on auto-pay</h2>
          <p className="mt-0.5 text-xs text-ink-3">
            Students who turn it on save a card, and each flight is charged to it automatically after check-in. Stripe&apos;s card fees apply to each charge.
            {" "}{on ? "Turning this off stops automatic charges right away." : "When it's off, students can still pay by card whenever they choose. If you turn it back on, students with a card already saved are emailed right away."}
          </p>
          {!paymentsOn && <p className="mt-1 text-xs text-ink-3">Works once online payments are set up above.</p>}
          {error && <p role="alert" className="mt-1 text-xs text-red-300">{error}</p>}
        </div>
        <button type="button" role="switch" aria-checked={on} aria-labelledby="autopay-label" onClick={toggle} disabled={pending}
          className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition disabled:opacity-60 ${on ? "border-emerald-400 bg-emerald-500" : "border-line bg-panel-2"}`}>
          <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${on ? "translate-x-6" : "translate-x-1"}`} />
        </button>
      </div>
    </section>
  );
}
