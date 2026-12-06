import { windComponents, trueToMagnetic } from "./crosswind";
import { MARGINS } from "./minimums";
import { resolveTaf, segmentsInWindow } from "./taf";
import type { Conditions, Evaluation, Metar, Minimums, Reason, Taf, WeatherFlag } from "./types";

const RANK: Record<WeatherFlag, number> = { green: 0, yellow: 1, red: 2 };
const worse = (a: WeatherFlag, b: WeatherFlag) => (RANK[a] >= RANK[b] ? a : b);

/** METAR is used when the flight starts within this lead time (or is already under way). */
export const METAR_LEAD_SECONDS = 2 * 3600;
/** Ignore observations older than this. */
export const METAR_MAX_AGE_SECONDS = 3 * 3600;

const r1 = (n: number) => Math.round(n * 10) / 10;

function rateUpper(value: number, limit: number): WeatherFlag {
  if (value > limit) return "red";
  if (value >= limit * MARGINS.windFraction) return "yellow";
  return "green";
}
function rateCeiling(ceil: number, min: number): WeatherFlag {
  if (ceil < min) return "red";
  if (ceil < min * MARGINS.ceilingFactor) return "yellow";
  return "green";
}
function rateVis(vis: number, min: number): WeatherFlag {
  if (vis < min) return "red";
  if (vis < min * MARGINS.visibilityFactor) return "yellow";
  return "green";
}

/** Hazardous present weather regardless of student limits. */
function rateWx(wx: string): { severity: WeatherFlag; text: string } | null {
  let found: { severity: WeatherFlag; text: string } | null = null;
  for (const tok of wx.toUpperCase().split(/\s+/).filter(Boolean)) {
    const b = tok.replace(/^[+-]/, "");
    let hit: { severity: WeatherFlag; text: string } | null = null;
    if (b.startsWith("VC")) {
      if (b.includes("TS")) hit = { severity: "yellow", text: `Thunderstorm in the vicinity (${tok})` };
    } else if (b.includes("TS")) {
      hit = { severity: "red", text: `Thunderstorm (${tok})` };
    } else if (/^(FZRA|FZDZ|PL|GR|GS)$/.test(b)) {
      hit = { severity: "red", text: `Freezing / icing precipitation (${tok})` };
    }
    if (hit && (!found || RANK[hit.severity] > RANK[found.severity])) found = hit;
  }
  return found;
}

/** Evaluate ONE conditions snapshot. Returns only yellow/red reasons. */
export function evaluateConditions(
  c: Conditions,
  m: Minimums,
  rwyMag: number,
  magVar: number,
  ctx: { source: "METAR" | "TAF"; label: string; tentative: boolean; validFrom?: number; validTo?: number },
): Reason[] {
  const out: Reason[] = [];
  const push = (metric: Reason["metric"], severity: WeatherFlag, value: Reason["value"], limit: number | null, text: string) => {
    if (severity === "green") return;
    // TEMPO / PROB groups are "possible" conditions: never stronger than yellow.
    const sev = ctx.tentative ? "yellow" : severity;
    out.push({ metric, severity: sev, source: ctx.source, label: ctx.label, value, limit, text: ctx.tentative ? `Possible: ${text}` : text, validFrom: ctx.validFrom, validTo: ctx.validTo });
  };

  const speed = Math.max(c.wspd ?? 0, c.wgst ?? 0);
  if (c.wspd !== null || c.wgst !== null) {
    if (m.maxWindKts !== null) {
      push("wind", rateUpper(speed, m.maxWindKts), speed, m.maxWindKts, `Wind ${speed} kt (max ${m.maxWindKts})${c.wgst ? ", gusting" : ""}`);
    }
    if (m.maxCrosswindKts !== null) {
      const w = windComponents({ windDirTrue: c.wdir, speedKt: speed, runwayHeadingMag: rwyMag, magneticVariationDeg: magVar });
      const xw = r1(w.crosswindKt);
      push("crosswind", rateUpper(w.crosswindKt, m.maxCrosswindKts), xw, m.maxCrosswindKts,
        `Crosswind ${xw} kt${w.assumedWorstCase ? " (variable wind, worst case)" : ""} (max ${m.maxCrosswindKts})`);
    }
  }
  if (m.minCeilingFt !== null && c.ceilingKnown && c.ceilingFt !== null) {
    push("ceiling", rateCeiling(c.ceilingFt, m.minCeilingFt), c.ceilingFt, m.minCeilingFt, `Ceiling ${c.ceilingFt} ft (min ${m.minCeilingFt})`);
  }
  if (m.minVisibilitySm !== null && c.visibSm !== null) {
    push("visibility", rateVis(c.visibSm, m.minVisibilitySm), c.visibSm, m.minVisibilitySm, `Visibility ${c.visibSm} SM (min ${m.minVisibilitySm})`);
  }
  const wx = rateWx(c.wx);
  if (wx) push("weather", wx.severity, c.wx, null, wx.text);
  return out;
}

export type EvaluateInput = {
  /** Flight window, unix seconds. */
  startSec: number;
  endSec: number;
  nowSec: number;
  minimums: Minimums;
  /** Primary runway heading, degrees MAGNETIC. */
  runwayHeadingMag: number;
  /** Positive EAST. 0 if unknown (<~5° error at most US fields, but set it per airport). */
  magneticVariationDeg?: number;
  metar: Metar | null;
  taf: Taf | null;
};

/** Combine METAR (near-term) + TAF segments (whole window) into one green/yellow/red verdict. */
export function evaluateWindow(i: EvaluateInput): Evaluation {
  const magVar = i.magneticVariationDeg ?? 0;
  const reasons: Reason[] = [];
  const notes: string[] = [];
  let flag: WeatherFlag = "green";
  const duration = Math.max(1, i.endSec - i.startSec);

  // 1) Current observation, when the flight is imminent or in progress.
  const useMetar =
    i.metar !== null &&
    i.endSec > i.nowSec &&
    i.startSec - i.nowSec <= METAR_LEAD_SECONDS &&
    i.nowSec - i.metar.obsTime <= METAR_MAX_AGE_SECONDS;
  if (i.metar && !useMetar && i.startSec - i.nowSec <= METAR_LEAD_SECONDS && i.nowSec - i.metar.obsTime > METAR_MAX_AGE_SECONDS) {
    notes.push("Latest METAR is more than 3 hours old and was ignored.");
  }
  if (useMetar && i.metar) {
    const rs = evaluateConditions(i.metar.cond, i.minimums, i.runwayHeadingMag, magVar, { source: "METAR", label: "METAR", tentative: false });
    for (const r of rs) flag = worse(flag, r.severity);
    reasons.push(...rs);
  }

  // 2) Forecast periods overlapping the window.
  let tafCoverageSec = 0;
  if (i.taf) {
    const segs = segmentsInWindow(resolveTaf(i.taf), i.startSec, i.endSec);
    const bases = segs.filter((s) => !s.tentative);
    const lo = Math.max(i.startSec, i.taf.validFrom);
    const hi = Math.min(i.endSec, i.taf.validTo);
    tafCoverageSec = Math.max(0, hi - lo);
    for (const s of segs) {
      const rs = evaluateConditions(s.cond, i.minimums, i.runwayHeadingMag, magVar, {
        source: "TAF", label: s.label, tentative: s.tentative, validFrom: s.from, validTo: s.to,
      });
      for (const r of rs) flag = worse(flag, r.severity);
      reasons.push(...rs);
    }
    if (bases.length === 0 && segs.length === 0) notes.push("TAF does not cover the flight window.");
  }

  // METAR is a snapshot, so only a TAF can cover the whole window.
  const hasAny = useMetar || tafCoverageSec > 0;
  let status: Evaluation["status"] = "no_data";
  if (hasAny) {
    status = tafCoverageSec >= duration * 0.99 ? "evaluated" : "partial";
    if (status === "partial") notes.push("Forecast does not cover the whole flight window.");
  } else {
    notes.push("No usable METAR or TAF for this window.");
  }

  reasons.sort((a, b) => RANK[b.severity] - RANK[a.severity]);
  return {
    flag: hasAny ? flag : null,
    status,
    reasons,
    minimums: i.minimums,
    runwayHeadingMag: i.runwayHeadingMag,
    magneticVariationDeg: magVar,
    evaluatedAt: new Date(i.nowSec * 1000).toISOString(),
    notes,
  };
}

export { trueToMagnetic };
