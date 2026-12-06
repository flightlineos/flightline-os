import type { Conditions, Taf, TafGroup, TafSegment } from "./types";

const EMPTY: Conditions = { wdir: null, wspd: null, wgst: null, visibSm: null, ceilingFt: null, ceilingKnown: false, wx: "" };

/** Overlay the elements a change group actually states onto the prevailing conditions. */
function overlay(base: Conditions, g: TafGroup["cond"]): Conditions {
  const next = { ...base };
  if (g.wspd !== undefined || g.wdir !== undefined) {
    next.wdir = g.wdir ?? null;
    next.wspd = g.wspd ?? null;
    next.wgst = g.wgst ?? null;
  }
  if (g.visibSm !== undefined) next.visibSm = g.visibSm;
  if (g.ceilingKnown) {
    next.ceilingFt = g.ceilingFt ?? null;
    next.ceilingKnown = true;
  }
  if (g.wx !== undefined) next.wx = /^NSW$/i.test(g.wx.trim()) ? "" : g.wx;
  return next;
}

/**
 * Resolve a TAF into time segments.
 *  - Initial / FM: replaces the prevailing conditions entirely.
 *  - BECMG: overlays changed elements from timeFrom; the OLD conditions stay in force until
 *    timeBec (both evaluated during the transition, i.e. worst case).
 *  - TEMPO / PROB: overlay on whatever prevails when the group starts, for its window only;
 *    marked tentative (the evaluator caps these at yellow).
 */
export function resolveTaf(taf: Taf): TafSegment[] {
  const bases: TafSegment[] = [];
  const overlays: TafSegment[] = [];
  let prevailing: Conditions = EMPTY;

  for (const g of taf.groups) {
    const c = g.fcstChange;
    if (c === "TEMPO" || c === "PROB") {
      const active = [...bases].reverse().find((b) => b.from <= g.timeFrom && b.to > g.timeFrom)?.cond ?? prevailing;
      overlays.push({
        from: g.timeFrom,
        to: g.timeTo,
        cond: overlay(active, g.cond),
        tentative: true,
        label: c === "PROB" ? `PROB${g.probability ?? ""}` : "TEMPO",
      });
      continue;
    }
    if (c === "BECMG") {
      const prev = bases[bases.length - 1];
      if (prev) prev.to = Math.max(prev.to, g.timeBec ?? g.timeFrom);
      prevailing = overlay(prevailing, g.cond);
    } else {
      prevailing = overlay(EMPTY, g.cond); // initial / FM state every element
    }
    bases.push({ from: g.timeFrom, to: g.timeTo, cond: prevailing, tentative: false, label: c ?? "INITIAL" });
  }
  return [...bases, ...overlays];
}

/** Segments overlapping [start, end) (unix seconds). */
export function segmentsInWindow(segs: TafSegment[], start: number, end: number): TafSegment[] {
  return segs.filter((s) => s.from < end && s.to > start);
}
