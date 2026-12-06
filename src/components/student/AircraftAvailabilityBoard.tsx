"use client";

import { useMemo, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, Plane } from "lucide-react";
import { addDays, fmtTime, todayInTz, zonedToUtcMs } from "@/lib/dispatch/time";
import { overlaps } from "@/lib/student/availability";
import type { MyFlightsData } from "@/lib/student/load";

export type BookingPrefill = { date?: string; time?: string; aircraftId?: string };

const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

function formatDayPill(dateStr: string, tz: string): string {
  const ms = zonedToUtcMs(dateStr, 12, 0, tz);
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(ms);
}

export default function AircraftAvailabilityBoard({
  data,
  onSelectSlot,
}: {
  data: MyFlightsData;
  onSelectSlot: (prefill: BookingPrefill) => void;
}) {
  const tz = data.timezone;
  const minDate = useMemo(() => todayInTz(tz), [tz]);
  const maxDate = useMemo(() => addDays(minDate, 89), [minDate]);
  const [selectedDate, setSelectedDate] = useState<string>(() => minDate);

  const dayChips = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(minDate, i)),
    [minDate]
  );

  return (
    <section aria-label="Aircraft Availability" className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
            <Plane className="h-5 w-5 text-emerald-400" aria-hidden /> Aircraft Availability
          </h2>
          <p className="text-xs text-ink-3">Tap any open green hour block to book that aircraft and time.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 text-xs text-ink-2 mr-2">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500/80" /> Open
            <span className="ml-2 inline-block h-2.5 w-2.5 rounded-sm bg-red-500/40" /> Booked / Grounded
          </div>

          <div className="inline-flex items-center rounded-lg border border-line bg-panel-2 p-0.5">
            <button
              type="button"
              disabled={selectedDate <= minDate}
              onClick={() => setSelectedDate((d) => addDays(d, -1))}
              aria-label="Previous day"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-2 hover:bg-white/5 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <label className="relative inline-flex items-center gap-1.5 px-2.5 text-xs font-semibold text-ink">
              <Calendar className="h-3.5 w-3.5 text-ink-3" />
              <input
                type="date"
                aria-label="Select availability date"
                value={selectedDate}
                min={minDate}
                max={maxDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="bg-transparent font-mono text-xs text-ink focus:outline-none"
              />
            </label>
            <button
              type="button"
              disabled={selectedDate >= maxDate}
              onClick={() => setSelectedDate((d) => addDays(d, 1))}
              aria-label="Next day"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-2 hover:bg-white/5 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
        {dayChips.map((d) => {
          const active = d === selectedDate;
          return (
            <button
              key={d}
              type="button"
              onClick={() => setSelectedDate(d)}
              className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "border-emerald-500 bg-emerald-500 text-canvas"
                  : "border-line bg-panel-2 text-ink-2 hover:text-ink"
              }`}
            >
              {d === minDate ? "Today" : formatDayPill(d, tz)}
            </button>
          );
        })}
      </div>

      {data.aircraft.length === 0 ? (
        <p className="mt-3 rounded-lg bg-panel-2 p-4 text-sm text-ink-2">No aircraft configured for this flight school yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-[11px] font-mono uppercase text-ink-3">
                <th className="py-2 pr-3 font-semibold">Aircraft</th>
                {HOURS.map((hr) => (
                  <th key={hr} className="px-1 py-2 text-center font-medium">
                    {String(hr).padStart(2, "0")}:00
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {data.aircraft.map((ac) => (
                <tr key={ac.id}>
                  <td className="py-2.5 pr-3 align-middle">
                    <div className="font-mono text-sm font-bold text-ink">{ac.tail}</div>
                    <div className="text-xs text-ink-3">{ac.makeModel ?? "Aircraft"}</div>
                  </td>
                  {HOURS.map((hr) => {
                    const slotStart = zonedToUtcMs(selectedDate, hr, 0, tz);
                    const slotEnd = slotStart + 60 * 60_000;
                    const isPast = slotStart <= data.nowMs;
                    const isBusy = data.busy.some(
                      (b) => b.aircraftId === ac.id && overlaps(slotStart, slotEnd, b.startMs, b.endMs)
                    );
                    const isUnavailable = !ac.available || isBusy || isPast;
                    const timeStr = `${String(hr).padStart(2, "0")}:00`;

                    return (
                      <td key={hr} className="p-1">
                        {isUnavailable ? (
                          <div
                            title={!ac.available ? "Aircraft unavailable" : isPast ? "Past time" : "Booked"}
                            className={`flex h-9 items-center justify-center rounded border text-[10px] font-semibold ${
                              !ac.available || isBusy
                                ? "border-red-500/30 bg-red-500/15 text-red-300"
                                : "border-line/40 bg-panel-2/40 text-ink-3/50"
                            }`}
                          >
                            {!ac.available ? "Maint" : isBusy ? "Busy" : "—"}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectSlot({ date: selectedDate, time: timeStr, aircraftId: ac.id })}
                            title={`Book ${ac.tail} on ${selectedDate} at ${fmtTime(slotStart, tz)}`}
                            className="flex h-9 w-full items-center justify-center rounded border border-emerald-500/35 bg-emerald-500/15 text-[10px] font-semibold text-emerald-300 transition-colors hover:border-emerald-400 hover:bg-emerald-500/30"
                          >
                            Open
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
