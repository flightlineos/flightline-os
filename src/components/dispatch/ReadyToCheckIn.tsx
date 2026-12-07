"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, Plane } from "lucide-react";
import { fmtTime } from "@/lib/dispatch/time";
import type { DispatchData, ReservationLite } from "@/lib/dispatch/types";

const TYPE: Record<ReservationLite["flightType"], string> = { dual: "Dual", solo: "Solo", ground: "Ground", sim: "Sim" };

/**
 * Today's flights that are flying now or start within the hour, with a big Check in button each.
 * Sits above the grid so it's the first thing an instructor sees on a phone at the ramp.
 */
export default function ReadyToCheckIn({ data, onCheckIn }: { data: DispatchData; onCheckIn: (id: string) => void }) {
  // The clock is read after mount so server and client render the same markup.
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  if (!data.isToday || nowMs === null) return null;
  const due = data.reservations
    .filter((r) => r.status === "booked" && r.startMs <= nowMs + 3_600_000)
    .sort((a, b) => a.startMs - b.startMs);
  if (due.length === 0) return null;

  return (
    <section aria-label="Ready to check in" className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-2">Ready to check in <span className="font-normal normal-case tracking-normal text-ink-3">· now or within the hour</span></h2>
        <Link href="/squawks" className="inline-flex min-h-[40px] items-center rounded-lg border border-line bg-panel px-3 text-xs font-semibold text-ink">Report squawk</Link>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {due.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel p-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 font-bold text-ink">
                <Plane className="h-4 w-4 shrink-0" aria-hidden />
                <span className="truncate font-mono">{r.tail ?? `${TYPE[r.flightType]} session`}</span>
              </p>
              <p className="truncate text-sm text-ink-2">{r.studentName}{r.cfiName ? ` · ${r.cfiName}` : ""}</p>
              <p className="font-mono text-xs tabular-nums text-ink-3">{TYPE[r.flightType]} · {fmtTime(r.startMs, data.timezone)}–{fmtTime(r.endMs, data.timezone)}</p>
            </div>
            <button type="button" onClick={() => onCheckIn(r.id)} className="inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-500">
              <ClipboardCheck className="h-5 w-5" aria-hidden /> Check in
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
