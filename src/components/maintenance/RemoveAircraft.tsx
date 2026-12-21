"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { removeAircraft } from "@/lib/fleet/actions";

export type Removed = { tail: string; canSwitchDown: boolean };

/** "Remove from fleet" at the bottom of an aircraft card, with a confirmation step. */
export default function RemoveAircraft({ aircraftId, tail, onRemoved }: { aircraftId: string; tail: string; onRemoved: (r: Removed) => void }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function remove() {
    setError(null);
    start(async () => {
      const r = await removeAircraft({ aircraftId });
      if (!r.ok) { setError(r.message); return; }
      onRemoved({ tail: r.tail, canSwitchDown: r.canSwitchDown });
      router.refresh();
    });
  }

  if (!confirming) {
    return (
      <div className="mt-3 flex justify-end border-t border-line pt-3">
        <button type="button" onClick={() => setConfirming(true)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-ink-3 hover:bg-white/5 hover:text-red-300">
          <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove from fleet
        </button>
      </div>
    );
  }
  return (
    <div role="alertdialog" aria-labelledby={`rm-h-${aircraftId}`} className="mt-3 rounded-lg border border-red-500/30 bg-red-500/5 p-3">
      <p id={`rm-h-${aircraftId}`} className="text-sm font-bold text-ink">Remove {tail} from your fleet?</p>
      <p className="mt-1 text-sm text-ink-2">It comes off the schedule and this page. Past flights, bills and squawks stay in your records. Sold it by mistake? Add the same tail number again to bring it back.</p>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-red-300">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={remove} disabled={pending} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-500 disabled:opacity-60">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />} Remove {tail}
        </button>
        <button type="button" onClick={() => { setConfirming(false); setError(null); }} disabled={pending} className="inline-flex min-h-[40px] items-center rounded-lg border border-line px-4 text-sm font-semibold text-ink-2 hover:text-ink">Cancel</button>
      </div>
    </div>
  );
}
