"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight, ClipboardCheck, Pause } from "lucide-react";
import { fmtTime } from "@/lib/dispatch/time";
import type { DispatchData, ReservationLite } from "@/lib/dispatch/types";

const TYPE: Record<ReservationLite["flightType"], string> = { dual: "Dual", solo: "Solo", ground: "Ground lesson", sim: "Sim" };

/**
 * An instructor's own flights for the day, in order: the phone view of the dispatch board.
 * Check in opens the same sheet the board uses; tapping a flight opens its details.
 */
export default function MyDay({ data, personId, onOpen, onCheckIn }: { data: DispatchData; personId: string; onOpen: (id: string) => void; onCheckIn: (id: string) => void }) {
  // Clock read after mount so server and client render the same markup.
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const mine = data.reservations.filter((r) => r.cfiId === personId).sort((a, b) => a.startMs - b.startMs);
  const nextId = nowMs === null ? null : mine.find((r) => r.status === "booked" && r.endMs >= nowMs)?.id ?? null;
  const left = nowMs === null ? null : mine.filter((r) => r.status === "booked" && r.endMs >= nowMs).length;

  return (
    <section aria-label="My day" className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-ink">My day</h2>
        <p className="text-sm text-ink-3">
          {mine.length === 0 ? "" : data.isToday && left !== null ? (left === 0 ? "All done" : `${left} to go`) : `${mine.length} flight${mine.length === 1 ? "" : "s"}`}
        </p>
      </div>

      {mine.length === 0 ? (
        <p className="rounded-xl border border-line bg-panel p-4 text-sm text-ink-2">Nothing on your schedule this day. Switch to <strong className="text-ink">Full board</strong> to see the whole school.</p>
      ) : (
        <ul className="space-y-2">
          {mine.map((r) => {
            const done = r.status === "checked_in";
            const now = nowMs !== null && r.startMs <= nowMs && r.endMs >= nowMs && !done;
            const canCheckIn = !done && nowMs !== null && r.startMs <= nowMs + 3_600_000;
            const next = r.id === nextId;
            return (
              <li key={r.id} className={`rounded-2xl border p-3 ${next ? "border-2 border-emerald-500/60 bg-emerald-500/[0.07]" : done ? "border-line/60 bg-panel/50" : "border-line bg-panel"}`}>
                <button type="button" onClick={() => onOpen(r.id)} className="flex w-full items-start justify-between gap-3 text-left">
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={`font-mono text-lg font-bold tabular-nums ${done ? "text-ink-3" : "text-ink"}`}>{fmtTime(r.startMs, data.timezone)} – {fmtTime(r.endMs, data.timezone)}</span>
                      {now && <span className="rounded-md bg-emerald-500 px-1.5 py-0.5 text-[11px] font-bold uppercase text-canvas">Now</span>}
                      {!now && next && <span className="rounded-md border border-emerald-500/50 px-1.5 py-0.5 text-[11px] font-bold uppercase text-emerald-300">Next</span>}
                      {done && <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-3"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Checked in</span>}
                      {r.weatherHold && !done && <span className="inline-flex items-center gap-1 rounded-md bg-amber-400 px-1.5 py-0.5 text-[11px] font-bold text-canvas"><Pause className="h-3 w-3" aria-hidden /> WX HOLD</span>}
                    </span>
                    <span className={`mt-0.5 block truncate text-base font-semibold ${done ? "text-ink-3" : "text-ink"}`}>{r.studentName}</span>
                    <span className="block truncate text-sm text-ink-3">{TYPE[r.flightType]}{r.tail ? <> · <span className="font-mono">{r.tail}</span></> : ""}{r.icao ? ` · ${r.icao}` : ""}</span>
                    {!done && r.lastLesson && (r.lastLesson.nextUp || r.lastLesson.workOn) && (
                      <span className="mt-1 block text-sm text-sky-200"><span className="font-semibold">Last time: </span>{r.lastLesson.nextUp ? `next was ${r.lastLesson.nextUp}` : `work on ${r.lastLesson.workOn}`}</span>
                    )}
                    {done && r.cfiId && (r.debrief
                      ? <span className="mt-1 block text-xs font-semibold text-emerald-300">Lesson notes sent</span>
                      : <span className="mt-1 block text-xs font-semibold text-sky-300">Add lesson notes →</span>)}
                  </span>
                  <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-ink-3" aria-hidden />
                </button>
                {canCheckIn && (
                  <button type="button" onClick={() => onCheckIn(r.id)} className="mt-2 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 text-base font-bold text-white hover:bg-emerald-500">
                    <ClipboardCheck className="h-5 w-5" aria-hidden /> Check in
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Link href="/squawks" className="inline-flex min-h-[44px] items-center rounded-lg border border-line bg-panel px-3 text-sm font-semibold text-ink">Report squawk</Link>
    </section>
  );
}
