import type { AircraftLite, DispatchData, PersonLite, ReservationLite } from "./types";

/** Visible hours and scale of the dispatch grid. */
export const GRID = { startHour: 6, endHour: 22, pxPerHour: 64, minBlockPx: 30 } as const;

export type Tone = "green" | "yellow" | "red" | "gray" | "na" | "done";

export type ToneInfo = {
  tone: Tone;
  /** true => the verdict only covers part of the flight (shown with a dashed border). */
  partial: boolean;
  /** Short text so color is never the only signal. */
  label: string;
};

/**
 * Color rule for a reservation block:
 *  - checked in        -> done (muted)
 *  - ground / sim      -> na   (no weather evaluation applies)
 *  - never evaluated, or no usable METAR/TAF -> gray
 *  - partial coverage  -> gray when the verdict is green (can't claim "good"), but yellow/red stay
 *                         visible (dashed) because a known problem must never be hidden behind gray.
 */
export function reservationTone(r: Pick<ReservationLite, "status" | "aircraftId" | "weatherFlag" | "weatherStatus">): ToneInfo {
  if (r.status === "checked_in") return { tone: "done", partial: false, label: "Checked in" };
  if (!r.aircraftId) return { tone: "na", partial: false, label: "No weather check" };
  if (r.weatherStatus === null || r.weatherStatus === "no_data") return { tone: "gray", partial: false, label: "No weather data" };
  const partial = r.weatherStatus === "partial";
  if (partial && r.weatherFlag === "green") return { tone: "gray", partial: true, label: "Partial weather data" };
  const label = r.weatherFlag === "green" ? "Within minimums" : r.weatherFlag === "yellow" ? "Marginal weather" : "Exceeds minimums";
  return { tone: r.weatherFlag, partial, label: partial ? `${label} (partial forecast)` : label };
}

// Full class strings (Tailwind only generates classes it can see in source files).
export const TONE_STYLES: Record<Tone, { block: string; chip: string }> = {
  // Dark-canvas treatment: tinted fill + saturated border; the chip carries the solid color.
  green: { block: "bg-emerald-500/15 border-emerald-500 text-ink", chip: "bg-emerald-500 text-canvas" },
  yellow: { block: "bg-amber-400/15 border-amber-400 text-ink", chip: "bg-amber-400 text-canvas" },
  red: { block: "bg-red-500/15 border-red-500 text-ink", chip: "bg-red-500 text-canvas" },
  gray: { block: "bg-ink-3/20 border-ink-3 text-ink", chip: "bg-ink-3 text-canvas" },
  na: { block: "bg-emerald-400/10 border-emerald-400/60 text-ink", chip: "bg-emerald-400 text-canvas" },
  done: { block: "bg-panel border-line text-ink-3", chip: "bg-line text-ink-2" },
};

export type BlockGeometry = { top: number; height: number; clippedTop: boolean; clippedBottom: boolean };

/** Pixel box of [startMs,endMs) inside the visible window, or null when entirely outside it. */
export function blockGeometry(
  startMs: number, endMs: number, gridStartMs: number, gridEndMs: number,
  pxPerHour: number = GRID.pxPerHour, minPx: number = GRID.minBlockPx,
): BlockGeometry | null {
  if (endMs <= gridStartMs || startMs >= gridEndMs) return null;
  const s = Math.max(startMs, gridStartMs);
  const e = Math.min(endMs, gridEndMs);
  const top = ((s - gridStartMs) / 3_600_000) * pxPerHour;
  const height = Math.max(minPx, ((e - s) / 3_600_000) * pxPerHour);
  return { top, height, clippedTop: startMs < gridStartMs, clippedBottom: endMs > gridEndMs };
}

/** y offset inside a column -> epoch ms, snapped to `snapMin` minutes (for "tap empty slot to book"). */
export function offsetToMs(yPx: number, gridStartMs: number, pxPerHour: number = GRID.pxPerHour, snapMin = 15): number {
  const raw = gridStartMs + (Math.max(0, yPx) / pxPerHour) * 3_600_000;
  const snap = snapMin * 60_000;
  return Math.floor((raw - gridStartMs) / snap) * snap + gridStartMs;
}

export type Block = { reservation: ReservationLite; geometry: BlockGeometry };

export type Column = {
  key: string;
  kind: "aircraft" | "cfi";
  id: string;
  label: string;
  sublabel: string | null;
  /** Aircraft that cannot be booked (grounded / in maintenance). */
  unavailable: boolean;
  unavailableReason: string | null;
  blocks: Block[];
};

function maintenanceSummary(a: AircraftLite): string | null {
  const parts: string[] = [];
  if (a.isForHire && a.hoursTo100 !== null) {
    parts.push(`${a.hoursTo100.toFixed(1)} h to 100-hr`);
  }
  const checks: [string, number | null][] = [
    ["Annual", a.daysToAnnual],
    ["ELT", a.daysToElt],
    ["XPDR", a.daysToTransponder],
  ];
  for (const [label, days] of checks) {
    if (days !== null && days <= 30) {
      parts.push(days < 0 ? `${label} ${Math.abs(days)}d overdue` : `${label} in ${days}d`);
    }
  }
  return parts.length ? parts.join(" · ") : null;
}

/**
 * One column per aircraft, then one per instructor. A dual flight appears in BOTH its aircraft and its
 * instructor column. Inactive instructors only get a column when they still have a reservation in view.
 */
export function buildColumns(d: Pick<DispatchData, "aircraft" | "cfis" | "reservations" | "gridStartMs" | "gridEndMs">): Column[] {
  const blocksFor = (match: (r: ReservationLite) => boolean): Block[] =>
    d.reservations
      .filter(match)
      .map((reservation) => ({ reservation, geometry: blockGeometry(reservation.startMs, reservation.endMs, d.gridStartMs, d.gridEndMs) }))
      .filter((b): b is Block => b.geometry !== null)
      .sort((a, b) => a.geometry.top - b.geometry.top);

  const aircraft: Column[] = [...d.aircraft]
    .sort((a, b) => a.tail.localeCompare(b.tail))
    .map((a) => ({
      key: `ac:${a.id}`, kind: "aircraft", id: a.id, label: a.tail,
      sublabel: a.status !== "available" ? (a.status === "grounded" ? "Grounded" : "Maintenance") : [a.makeModel, maintenanceSummary(a)].filter(Boolean).join(" · ") || null,
      unavailable: a.status !== "available", unavailableReason: a.status !== "available" ? a.groundedReason ?? a.status : null,
      blocks: blocksFor((r) => r.aircraftId === a.id),
    }));

  const withRes = new Set(d.reservations.map((r) => r.cfiId).filter((x): x is string => !!x));
  const cfis: Column[] = [...d.cfis]
    .filter((c) => c.active || withRes.has(c.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({
      key: `cfi:${c.id}`, kind: "cfi", id: c.id, label: c.name, sublabel: c.active ? null : "Inactive",
      unavailable: false, unavailableReason: null, blocks: blocksFor((r) => r.cfiId === c.id),
    }));

  return [...aircraft, ...cfis];
}

export const hourMarks = (startHour: number, endHour: number): number[] =>
  Array.from({ length: endHour - startHour }, (_, i) => startHour + i);

export function nowLineTop(nowMs: number, gridStartMs: number, gridEndMs: number, pxPerHour: number = GRID.pxPerHour): number | null {
  return nowMs >= gridStartMs && nowMs <= gridEndMs ? ((nowMs - gridStartMs) / 3_600_000) * pxPerHour : null;
}

export type { PersonLite };
