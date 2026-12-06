"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CloudRain, Plane, ShieldAlert, UserCheck } from "lucide-react";
import { reservationTone, TONE_STYLES } from "@/lib/dispatch/grid";
import type { DispatchData, ReservationLite } from "@/lib/dispatch/types";

const PAGE_SIZE = 5;

function formatTimeRange(startMs: number, endMs: number, timeZone: string): string {
  const fmt = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
  return `${fmt.format(new Date(startMs))} – ${fmt.format(new Date(endMs))}`;
}

export default function UpcomingFlightsStrip({
  data,
  selectedId,
  onSelect,
}: {
  data: DispatchData;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const fleetSize = data.aircraft.length;
  const supportsFilterToggle = fleetSize >= 11;

  const [showAllDay, setShowAllDay] = useState(!data.isToday || fleetSize <= 10);

  useEffect(() => {
    setShowAllDay(!data.isToday || fleetSize <= 10);
  }, [data.date, data.isToday, fleetSize]);

  const sortedReservations = useMemo(
    () => [...data.reservations].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs),
    [data.reservations],
  );

  const visiblePool: ReservationLite[] = useMemo(() => {
    if (!supportsFilterToggle || showAllDay || !data.isToday) return sortedReservations;
    const now = Date.now();
    const upcoming = sortedReservations.filter((r) => r.endMs >= now && r.status !== "checked_in");
    return upcoming.length > 0 ? upcoming : sortedReservations;
  }, [sortedReservations, supportsFilterToggle, showAllDay, data.isToday]);

  const defaultOffset = useMemo(() => {
    if (visiblePool.length <= PAGE_SIZE) return 0;
    if (!data.isToday) return 0;
    const now = Date.now();
    const idx = visiblePool.findIndex((r) => r.endMs >= now && r.status !== "checked_in");
    if (idx <= 0) return 0;
    return Math.min(idx, Math.max(0, visiblePool.length - PAGE_SIZE));
  }, [visiblePool, data.isToday]);

  const [offset, setOffset] = useState(0);

  useEffect(() => {
    setOffset(defaultOffset);
  }, [defaultOffset, data.date, showAllDay]);

  const maxOffset = Math.max(0, visiblePool.length - PAGE_SIZE);
  const safeOffset = Math.min(offset, maxOffset);
  const slice = visiblePool.slice(safeOffset, safeOffset + PAGE_SIZE);
  const canPrev = safeOffset > 0;
  const canNext = safeOffset + PAGE_SIZE < visiblePool.length;

  const rangeStart = visiblePool.length === 0 ? 0 : safeOffset + 1;
  const rangeEnd = Math.min(visiblePool.length, safeOffset + slice.length);
  const openCount = visiblePool.filter((r) => r.status === "booked").length;
  const wxAlertCount = visiblePool.filter((r) => r.weatherHold || r.weatherFlag === "red").length;

  return (
    <section
      aria-label="Scheduled flights"
      className="rounded-2xl border border-line bg-panel p-3.5 shadow-sm"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-sm font-bold tracking-wide text-ink">
            {data.isToday && supportsFilterToggle && !showAllDay ? "Upcoming Flights" : "Day Flight Queue"}
          </h2>
          <span className="rounded-md border border-line bg-panel-2 px-2 py-0.5 font-mono text-[11px] text-ink-3">
            {visiblePool.length === 0 ? "0 scheduled" : `${rangeStart}–${rangeEnd} of ${visiblePool.length}`}
          </span>
          {openCount > 0 && (
            <span className="rounded-md border border-line bg-panel-2 px-2 py-0.5 font-mono text-[11px] text-ink-2">
              {openCount} open
            </span>
          )}
          {wxAlertCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-red-200">
              <ShieldAlert className="h-3 w-3" aria-hidden />
              {wxAlertCount} wx alert{wxAlertCount === 1 ? "" : "s"}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {supportsFilterToggle && data.isToday && (
            <div className="inline-flex rounded-xl border border-line bg-panel-2 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setShowAllDay(false)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  !showAllDay ? "bg-emerald-500 text-canvas" : "text-ink-2 hover:text-ink"
                }`}
              >
                Upcoming
              </button>
              <button
                type="button"
                onClick={() => setShowAllDay(true)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  showAllDay ? "bg-emerald-500 text-canvas" : "text-ink-2 hover:text-ink"
                }`}
              >
                All Day ({sortedReservations.length})
              </button>
            </div>
          )}

          {visiblePool.length > PAGE_SIZE && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOffset((prev) => Math.max(0, prev - 1))}
                disabled={!canPrev}
                aria-label="Previous flights"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-panel-2 text-ink transition hover:border-emerald-500 hover:text-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setOffset((prev) => Math.min(maxOffset, prev + 1))}
                disabled={!canNext}
                aria-label="Next flights"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-panel-2 text-ink transition hover:border-emerald-500 hover:text-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}
        </div>
      </div>

      {slice.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-panel-2/60 px-4 py-5 text-center text-xs text-ink-3">
          No flights scheduled for this date yet. Click a slot on the grid or use New reservation to book one.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {slice.map((r) => {
            const tone = reservationTone(r);
            const toneStyle = TONE_STYLES[tone.tone];
            const isSelected = r.id === selectedId;

            return (
              <button
                key={r.id}
                type="button"
                onClick={() => onSelect(r.id)}
                className={`flex flex-col justify-between rounded-xl border-2 p-3 text-left transition hover:brightness-105 ${
                  toneStyle.block
                } ${isSelected ? "ring-2 ring-emerald-500 ring-offset-2 ring-offset-panel" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-sm font-bold text-ink">
                    <Plane className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
                    <span>{r.tail ?? r.flightType.toUpperCase()}</span>
                  </div>
                  <span className="rounded bg-canvas/70 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-ink-2">
                    {r.flightType}
                  </span>
                </div>

                <div className="mt-1.5 font-mono text-xs font-semibold tabular-nums text-ink-2">
                  {formatTimeRange(r.startMs, r.endMs, data.timezone)}
                </div>

                <div className="mt-2 space-y-0.5 text-xs text-ink">
                  <p className="truncate font-semibold">{r.studentName}</p>
                  {r.cfiName && (
                    <p className="flex items-center gap-1 truncate text-[11px] text-ink-2">
                      <UserCheck className="h-3 w-3 shrink-0 text-ink-3" aria-hidden />
                      <span>CFI: {r.cfiName}</span>
                    </p>
                  )}
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 border-t border-line/60 pt-2 text-[11px]">
                  <span className="font-mono font-semibold text-ink-2">
                    {r.status === "checked_in" ? "Checked In" : r.icao ?? "Local"}
                  </span>
                  {r.weatherHold ? (
                    <span className="inline-flex items-center gap-1 rounded bg-red-500/20 px-1.5 py-0.5 font-semibold text-red-200">
                      <ShieldAlert className="h-3 w-3" aria-hidden /> Hold
                    </span>
                  ) : r.weatherFlag === "red" || r.weatherFlag === "yellow" ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-ink-2">
                      <CloudRain className="h-3 w-3" aria-hidden /> {r.weatherFlag.toUpperCase()}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
