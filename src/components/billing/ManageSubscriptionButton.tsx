"use client";

import { useState, useTransition } from "react";
import { Loader2, Settings2 } from "lucide-react";
import { openSubscriptionPortal } from "@/lib/payments/actions";

/** Admin: the school's own FlightLine plan (update card, see invoices, cancel) on Stripe's billing portal. */
export default function ManageSubscriptionButton() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="text-right">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => {
          setError(null);
          const r = await openSubscriptionPortal();
          if (r.ok) window.location.assign(r.url);
          else setError(r.message);
        })}
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-xs font-semibold text-ink-2 hover:text-ink disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Settings2 className="h-3.5 w-3.5" aria-hidden />} FlightLine subscription
      </button>
      {error && <p role="alert" className="mt-1 max-w-xs text-xs text-red-300">{error}</p>}
    </div>
  );
}
