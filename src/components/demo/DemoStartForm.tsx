"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

/** Plain form POST (the server sets the cookie and redirects); the button only shows progress and blocks double clicks. */
export default function DemoStartForm() {
  const [busy, setBusy] = useState(false);
  return (
    <form action="/api/demo/start" method="post" className="mt-8" onSubmit={(e) => { if (busy) e.preventDefault(); else setBusy(true); }}>
      <button type="submit" aria-busy={busy} className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-8 text-lg font-bold text-canvas shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 aria-busy:opacity-80">
        {busy ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Building your flight school…</> : "Open the demo"}
      </button>
      <p className="mt-3 text-xs text-ink-3">No sign-up. Takes about 5 seconds to set up.</p>
    </form>
  );
}
