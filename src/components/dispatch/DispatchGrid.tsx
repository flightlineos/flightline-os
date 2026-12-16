"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Plane, User, ShieldAlert } from "lucide-react";
import { GRID, TONE_STYLES, buildColumns, hourMarks, nowLineTop, offsetToMs, reservationTone, type Block, type Column } from "@/lib/dispatch/grid";
import { fmtHourLabel, fmtTime } from "@/lib/dispatch/time";
import type { DispatchData } from "@/lib/dispatch/types";

export type SlotPick = { kind: "aircraft" | "cfi"; id: string; startMs: number };
export type GridHeightMode = "compact" | "split" | "full";

type Props = {
  data: DispatchData;
  selectedId: string | null;
  gridHeight?: GridHeightMode;
  onSelect: (reservationId: string) => void;
  onSlot: (slot: SlotPick) => void;
  /** Landing-page animation only: a fixed "now" for the red line and the starting scroll. */
  nowOverrideMs?: number;
  /** Landing-page animation only: blocks drawn invisible (then faded in). */
  hiddenIds?: ReadonlySet<string>;
};

const COL_W = "w-36"; // 144px per resource column
const GUTTER_W = "w-14";

// Hour/half-hour hairlines and the unavailable hatch are the `efb-hours` / `efb-hatch` utilities in globals.css.
const hourVar = { "--hour-px": `${GRID.pxPerHour}px` } as React.CSSProperties;

function BlockButton({ block, column, data, selected, hidden, onSelect }: { block: Block; column: Column; data: DispatchData; selected: boolean; hidden?: boolean; onSelect: (id: string) => void }) {
  const r = block.reservation;
  const tone = reservationTone(r);
  const s = TONE_STYLES[tone.tone];
  const tz = data.timezone;
  const when = `${fmtTime(r.startMs, tz)}–${fmtTime(r.endMs, tz)}`;
  const second = column.kind === "aircraft" ? (r.cfiName ? `CFI ${r.cfiName}` : r.flightType === "solo" ? "Solo" : "") : r.tail ?? (r.flightType === "sim" ? "Simulator" : "Ground");
  const compact = block.geometry.height < 56;
  const label = `${when}, ${r.studentName}, ${r.flightType}${r.tail ? `, ${r.tail}` : ""}${r.cfiName ? `, instructor ${r.cfiName}` : ""}. ${tone.label}${r.soloAlert ? `. ${r.soloAlert.text}` : ""}`;

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      data-res-id={r.id}
      onClick={(e) => { e.stopPropagation(); onSelect(r.id); }}
      style={{ top: block.geometry.top, height: block.geometry.height }}
      className={`absolute inset-x-1 overflow-hidden rounded-lg border-2 px-1.5 py-1 text-left text-xs leading-tight transition ${s.block} ${selected ? "ring-4 ring-emerald-500/70" : "hover:brightness-125"} ${block.geometry.clippedTop ? "rounded-t-none" : ""} ${block.geometry.clippedBottom ? "rounded-b-none" : ""} ${hidden ? "opacity-0" : "opacity-100"} duration-500`}
    >
      <span className="flex items-center gap-1 font-semibold">
        <span className={`inline-flex h-4 items-center rounded-sm px-1 font-mono text-[10px] font-bold uppercase ${s.chip}`}>{tone.tone === "done" ? "done" : tone.tone === "hold" ? "hold" : r.flightType}</span>
        {r.weatherHold && <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden />}
        {r.soloAlert && <ShieldAlert className={`h-3.5 w-3.5 shrink-0 ${r.soloAlert.block ? "text-red-400" : "text-amber-300"}`} aria-hidden />}
      </span>
      <span className="mt-0.5 block truncate font-medium">{r.studentName}</span>
      {!compact && <span className="block truncate font-mono text-[11px] tabular-nums text-ink-2">{when}</span>}
      {!compact && second && <span className="block truncate text-ink-2">{second}</span>}
    </button>
  );
}

export default function DispatchGrid({ data, selectedId, gridHeight = "split", onSelect, onSlot, nowOverrideMs, hiddenIds }: Props) {
  const columns = useMemo(() => buildColumns(data), [data]);
  const hours = hourMarks(data.startHour, data.endHour);
  const totalPx = hours.length * GRID.pxPerHour;
  const scroller = useRef<HTMLDivElement>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const t = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const shownNow = nowOverrideMs ?? nowMs;
  const nowTop = data.isToday && shownNow !== null ? nowLineTop(shownNow, data.gridStartMs, data.gridEndMs) : null;

  // Start scrolled to "now" (today) or to the first block / morning (other days).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const first = columns.flatMap((c) => c.blocks).reduce<number | null>((m, b) => (m === null || b.geometry.top < m ? b.geometry.top : m), null);
    // Read the clock here: the `nowMs` state is still null on the first render, so using it would
    // always skip "now" and land on the first flight.
    const nowAtMount = data.isToday ? nowLineTop(nowOverrideMs ?? Date.now(), data.gridStartMs, data.gridEndMs) : null;
    const target = nowAtMount ?? first ?? GRID.pxPerHour;
    el.scrollTop = Math.max(0, target - 96);
    // run once per day shown
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.date]);

  if (columns.length === 0) {
    return <p className="rounded-lg border border-dashed border-line bg-panel p-6 text-center text-ink-2">Add aircraft and instructors to start scheduling.</p>;
  }

  const firstCfi = columns.findIndex((c) => c.kind === "cfi");

  return (
    <div ref={scroller} className="relative overflow-auto rounded-lg border border-line bg-panel" style={
        gridHeight === "compact"
          ? { height: 320, minHeight: 280 }
          : gridHeight === "full"
            ? { height: "78dvh", minHeight: 560 }
            : { height: "calc(100dvh - 22rem)", minHeight: 420 }
      } role="region" aria-label="Dispatch schedule" tabIndex={0}>
      <div className="min-w-max">
        {/* header row */}
        <div className="sticky top-0 z-30 flex border-b border-line bg-panel">
          <div className={`sticky left-0 z-40 ${GUTTER_W} shrink-0 border-r border-line bg-panel`} />
          {columns.map((c, i) => (
            <div key={c.key} title={c.unavailableReason ?? undefined} className={`${COL_W} shrink-0 border-r border-line px-2 py-2 ${i === firstCfi ? "border-l-4 border-l-ink-3" : ""} ${c.unavailable ? "bg-red-500/10" : ""}`}>
              <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-ink-3">
                {c.kind === "aircraft" ? <Plane className="h-3 w-3" aria-hidden /> : <User className="h-3 w-3" aria-hidden />}
                {c.kind === "aircraft" ? "Aircraft" : "Instructor"}
              </p>
              <p className={`truncate text-sm font-bold text-ink ${c.kind === "aircraft" ? "font-mono tracking-wide" : ""}`}>{c.label}</p>
              {c.sublabel && <p className={`truncate text-xs ${c.unavailable ? "font-semibold text-red-300" : "text-ink-3"}`}>{c.sublabel}</p>}
            </div>
          ))}
        </div>

        {/* body */}
        <div className="relative flex">
          <div className={`sticky left-0 z-20 ${GUTTER_W} shrink-0 border-r border-line bg-panel`} style={{ height: totalPx }}>
            {hours.map((h, i) => (
              <span key={h} className="absolute right-1.5 -translate-y-1/2 font-mono text-[11px] font-medium tabular-nums text-ink-3" style={{ top: Math.max(8, i * GRID.pxPerHour) }}>
                {fmtHourLabel(h)}
              </span>
            ))}
          </div>

          {columns.map((c, i) => (
            <div
              key={c.key}
              className={`relative ${COL_W} shrink-0 border-r border-line ${c.unavailable ? "efb-hatch cursor-not-allowed" : "efb-hours cursor-cell"} ${i === firstCfi ? "border-l-4 border-l-ink-3" : ""}`}
              style={{ ...hourVar, height: totalPx }}
              onClick={(e) => {
                if (c.unavailable) return;
                const rect = e.currentTarget.getBoundingClientRect();
                onSlot({ kind: c.kind, id: c.id, startMs: offsetToMs(e.clientY - rect.top, data.gridStartMs, GRID.pxPerHour) });
              }}
            >
              {c.busy.map((g, j) => (
                <div key={`busy:${j}`} aria-hidden title="Busy on their other calendar" style={{ top: g.top, height: g.height }}
                  className="pointer-events-none absolute inset-x-1 overflow-hidden rounded-lg border border-dashed border-ink-3/50 bg-[repeating-linear-gradient(135deg,rgb(148_163_184/0.14)_0,rgb(148_163_184/0.14)_6px,transparent_6px,transparent_12px)] px-1.5 py-1 text-[11px] font-semibold text-ink-3">
                  Busy
                </div>
              ))}
              {c.blocks.map((b) => (
                <BlockButton key={`${c.key}:${b.reservation.id}`} block={b} column={c} data={data} selected={selectedId === b.reservation.id} hidden={hiddenIds?.has(b.reservation.id)} onSelect={onSelect} />
              ))}
            </div>
          ))}

          {nowTop !== null && (
            <div aria-hidden className="pointer-events-none absolute left-0 right-0 z-10 flex items-center" style={{ top: nowTop }}>
              <span className={`${GUTTER_W} shrink-0`} />
              <span className="h-px flex-1 bg-red-500 shadow-[0_0_0_0.5px_rgb(239_68_68)]" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
