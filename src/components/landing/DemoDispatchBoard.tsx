"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, MousePointerClick } from "lucide-react";
import DispatchGrid from "@/components/dispatch/DispatchGrid";
import { buildDemoDispatchData } from "@/lib/demo/schedule";
import { addDays, fmtDateLong, fmtTime, todayInTz } from "@/lib/dispatch/time";

const btn =
  "liquid-glass-pill inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl px-3 text-sm font-medium text-ink transition hover:brightness-110 active:scale-[0.99]";

/**
 * The landing page's sample dispatch board: the real DispatchGrid fed with mock flights.
 * "Today" is the visitor's own date and time zone, so the board is always current and rolls
 * over at their midnight even if the page stays open.
 */
export default function DemoDispatchBoard() {
  const [timezone, setTimezone] = useState("America/Chicago");
  const [today, setToday] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const followingToday = useRef(true);

  // Resolve the visitor's zone and date after mount (avoids a server/client mismatch), then
  // re-check every minute so the board advances at midnight.
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Chicago";
    setTimezone(tz);
    const tick = () => {
      const now = Date.now();
      const t = todayInTz(tz, now);
      setNowMs(now);
      setToday(t);
      setDate((d) => (d === null || followingToday.current ? t : d));
    };
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);

  const data = useMemo(() => (date ? buildDemoDispatchData(date, timezone, nowMs) : null), [date, timezone, nowMs]);
  const selected = data?.reservations.find((r) => r.id === selectedId) ?? null;

  const go = (next: string) => {
    followingToday.current = next === today;
    setDate(next);
    setSelectedId(null);
    setHint(null);
  };

  if (!data || !date || !today) {
    return <div className="h-[392px] animate-pulse rounded-2xl border border-line bg-panel/60" aria-label="Loading sample schedule" />;
  }

  return (
    <div className="space-y-3">
      <nav aria-label="Choose day" className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => go(addDays(date, -1))} className={btn} aria-label="Previous day">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        <button type="button" onClick={() => go(today)} className={`${btn} ${date === today ? "text-vfr" : ""}`} aria-current={date === today ? "date" : undefined}>
          Today
        </button>
        <button type="button" onClick={() => go(addDays(date, 1))} className={btn} aria-label="Next day">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
        <h3 className="ml-1 font-mono text-sm font-semibold tabular-nums text-ink">{fmtDateLong(date)}</h3>
        <span className="font-mono text-[11px] text-ink-3">{data.reservations.length} flights</span>
        <label className="sr-only" htmlFor="demo-date">Go to date</label>
        <input
          id="demo-date"
          type="date"
          value={date}
          onChange={(e) => e.target.value && go(e.target.value)}
          className="liquid-glass-pill ml-auto hidden h-10 rounded-xl px-3 font-mono text-sm tabular-nums text-ink sm:block"
        />
      </nav>

      <DispatchGrid
        data={data}
        selectedId={selectedId}
        gridHeight="compact"
        onSelect={(id) => {
          setSelectedId((cur) => (cur === id ? null : id));
          setHint(null);
        }}
        onSlot={() => {
          setSelectedId(null);
          setHint("In your school's board, tapping an open slot books a flight for that aircraft or instructor.");
        }}
      />

      <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel/70 px-3 py-2 text-xs text-ink-2">
        {selected ? (
          <span>
            <strong className="text-ink">{selected.studentName}</strong> • {fmtTime(selected.startMs, timezone)}–{fmtTime(selected.endMs, timezone)} •{" "}
            {selected.tail ?? (selected.flightType === "sim" ? "Simulator" : "Ground")}
            {selected.cfiName ? ` with ${selected.cfiName}` : ""} • {selected.notes}
          </span>
        ) : (
          <span className="flex items-center gap-1.5">
            <MousePointerClick className="h-3.5 w-3.5 text-vfr" aria-hidden />
            {hint ?? "Sample schedule. Scroll the board, change the date, or tap a flight."}
          </span>
        )}
        <Link href="/trial" className="inline-flex items-center gap-1 font-semibold text-vfr hover:underline">
          Try it with your fleet <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
