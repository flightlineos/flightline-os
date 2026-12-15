"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { saveFlightTime } from "@/lib/training/progress-actions";
import type { FlightTimeRecord } from "@/lib/training/progress-load";
import FlightTimeFields, { draftFrom, parseDraft } from "./FlightTimeFields";

/** Standalone flight-time form (solo flights have no lesson notes). */
export default function FlightTimeForm({ reservationId, solo, initial, onDone, onCancel }: { reservationId: string; solo: boolean; initial?: FlightTimeRecord | null; onDone: () => void; onCancel: () => void }) {
  const [d, setD] = useState(draftFrom(initial));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = parseDraft(d);
    if (!p.ok) return setError(p.message);
    setError(null);
    start(async () => {
      const res = await saveFlightTime({ reservationId, ...p.value });
      if (!res.ok) return setError(res.message);
      onDone();
    });
  }
  return (
    <form onSubmit={submit} aria-label="Flight time" className="space-y-3 rounded-xl border border-line bg-panel p-3">
      <div>
        <h3 className="text-base font-bold text-ink">{solo ? "Solo flight time" : "Flight time"}</h3>
        <p className="text-xs text-ink-3">Counts toward the student&apos;s hours for their certificate.</p>
      </div>
      <FlightTimeFields id={reservationId} solo={solo} d={d} onChange={setD} />
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-base font-bold text-canvas disabled:opacity-60">{pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} Save</button>
        <button type="button" onClick={onCancel} className="min-h-[48px] rounded-lg border border-line bg-panel-2 px-4 text-sm font-semibold text-ink">Cancel</button>
      </div>
    </form>
  );
}
