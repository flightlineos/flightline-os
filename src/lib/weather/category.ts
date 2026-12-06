import { bestRunway } from "./crosswind";
import type { Conditions, Metar } from "./types";

export type FlightCategory = "VFR" | "MVFR" | "IFR" | "LIFR" | "UNKNOWN";

/** FAA flight categories from visibility (SM) and ceiling (ft AGL; null = no ceiling). */
export function flightCategory(visibSm: number | null, ceilingFt: number | null): FlightCategory {
  if (visibSm === null && ceilingFt === null) return "UNKNOWN";
  if ((ceilingFt !== null && ceilingFt < 500) || (visibSm !== null && visibSm < 1)) return "LIFR";
  if ((ceilingFt !== null && ceilingFt < 1000) || (visibSm !== null && visibSm < 3)) return "IFR";
  if ((ceilingFt !== null && ceilingFt <= 3000) || (visibSm !== null && visibSm <= 5)) return "MVFR";
  return "VFR";
}

export type MetarSummary = {
  category: FlightCategory;
  wind: string; // "270 @ 12 G18" | "Calm" | "VRB @ 4"
  visibility: string; // "10 SM"
  ceiling: string; // "BKN 4,500" style simplified: "4,500 ft" | "Unlimited" | "—"
  ageMinutes: number;
  /** Lowest-crosswind runway end right now, when the airport has runway data. */
  runway: { label: string; crosswindKt: number; headwindKt: number } | null;
};

const pad3 = (n: number) => String(Math.round(n) % 360 === 0 ? 360 : Math.round(n) % 360).padStart(3, "0");

export function windText(c: Pick<Conditions, "wdir" | "wspd" | "wgst">): string {
  if (c.wspd === null && c.wgst === null) return "—";
  if ((c.wspd ?? 0) === 0 && !(c.wgst ?? 0)) return "Calm";
  const dir = c.wdir === "VRB" || c.wdir === null ? "VRB" : pad3(c.wdir);
  return `${dir} @ ${c.wspd ?? 0}${c.wgst ? ` G${c.wgst}` : ""}`;
}

export function summarizeMetar(
  m: Metar, nowSec: number, airport: { runwayHeadings: number[]; magneticVariationDeg: number },
): MetarSummary {
  const c = m.cond;
  const speed = Math.max(c.wspd ?? 0, c.wgst ?? 0);
  const best = bestRunway({ windDirTrue: c.wdir, speedKt: speed, runwayHeadingsMag: airport.runwayHeadings, magneticVariationDeg: airport.magneticVariationDeg });
  return {
    category: flightCategory(c.visibSm, c.ceilingKnown ? c.ceilingFt : null),
    wind: windText(c),
    visibility: c.visibSm === null ? "—" : `${Number.isInteger(c.visibSm) ? c.visibSm : c.visibSm.toFixed(2).replace(/0+$/, "")} SM`,
    ceiling: !c.ceilingKnown ? "—" : c.ceilingFt === null ? "Unlimited" : `${c.ceilingFt.toLocaleString("en-US")} ft`,
    ageMinutes: Math.max(0, Math.round((nowSec - m.obsTime) / 60)),
    runway: best ? { label: best.label, crosswindKt: Math.round(best.crosswindKt * 10) / 10, headwindKt: Math.round(best.headwindKt * 10) / 10 } : null,
  };
}

export const CATEGORY_STYLES: Record<FlightCategory, string> = {
  // FAA flight-category colors (tokens: --color-vfr #10B981, mvfr #3B82F6, ifr #EF4444, lifr #D946EF).
  // Solid fill + canvas-dark text: every pair is >= 5:1 contrast. Same badge everywhere (weather bar, sheet, board).
  VFR: "bg-vfr text-canvas",
  MVFR: "bg-mvfr text-canvas",
  IFR: "bg-ifr text-canvas",
  LIFR: "bg-lifr text-canvas",
  UNKNOWN: "bg-ink-3 text-canvas",
};
