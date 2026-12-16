"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

const field = "h-12 w-full rounded-xl border border-line bg-panel px-3 text-base text-ink placeholder:text-ink-3 focus:border-emerald-500 focus:outline-none";

/** Plain form POST (the server sets the cookie and redirects); the button only shows progress and blocks double clicks. */
export default function DemoStartForm({ firstName = "", email = "" }: { firstName?: string; email?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <form action="/api/demo/start" method="post" className="mx-auto mt-8 max-w-sm text-left" onSubmit={(e) => { if (busy) e.preventDefault(); else setBusy(true); }}>
      <div className="space-y-3">
        <div>
          <label htmlFor="demo-first" className="mb-1 block text-sm font-medium text-ink-2">First name</label>
          <input id="demo-first" name="firstName" required maxLength={60} autoComplete="given-name" defaultValue={firstName} className={field} />
        </div>
        <div>
          <label htmlFor="demo-email" className="mb-1 block text-sm font-medium text-ink-2">Email</label>
          <input id="demo-email" name="email" type="email" required maxLength={254} autoComplete="email" defaultValue={email} className={field} />
        </div>
        {/* Bots fill this; people never see it. */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      </div>
      <button type="submit" aria-busy={busy} className="mt-4 inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-8 text-lg font-bold text-canvas shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 aria-busy:opacity-80">
        {busy ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Building your flight school…</> : "Open the demo"}
      </button>
      <p className="mt-3 text-center text-xs text-ink-3">No credit card, no sales call. Takes about 5 seconds to set up.</p>
    </form>
  );
}
