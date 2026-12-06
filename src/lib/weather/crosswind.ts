/** Pure wind math. Wind direction in METAR/TAF is degrees TRUE; runways are MAGNETIC. */

/** Smallest angle between two bearings, 0..180. */
export function angleDiff(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 540) % 360 - 180); // 0..180
  return d;
}

/** Convert a TRUE bearing to MAGNETIC. Variation is positive EAST (e.g. 5°W = -5). */
export function trueToMagnetic(trueDeg: number, variationEastDeg: number): number {
  return (((trueDeg - variationEastDeg) % 360) + 360) % 360;
}

export type WindComponents = { crosswindKt: number; headwindKt: number; assumedWorstCase: boolean };

/**
- crosswind = speed * sin(|wind - runway|); headwind = speed * cos(...) (negative = tailwind).
- speed should already be max(sustained, gust). Variable/unknown direction with wind => worst case
- (full speed treated as crosswind) so we never under-report.
 */
export function windComponents(opts: {
  windDirTrue: number | "VRB" | null;
  speedKt: number;
  runwayHeadingMag: number;
  magneticVariationDeg?: number;
}): WindComponents {
  const { windDirTrue, speedKt, runwayHeadingMag } = opts;
  if (speedKt <= 0) return { crosswindKt: 0, headwindKt: 0, assumedWorstCase: false };
  if (windDirTrue === null || windDirTrue === "VRB") {
    return { crosswindKt: speedKt, headwindKt: 0, assumedWorstCase: true };
  }
  const dirMag = trueToMagnetic(windDirTrue, opts.magneticVariationDeg ?? 0);
  const rad = (angleDiff(dirMag, runwayHeadingMag) * Math.PI) / 180;
  return {
    crosswindKt: Math.abs(speedKt * Math.sin(rad)),
    headwindKt: speedKt * Math.cos(rad),
    assumedWorstCase: false,
  };
}

export type BestRunwayResult = WindComponents & { label: string };

function formatRunwayLabel(headingMag: number): string {
  const normalized = (((Math.round(headingMag) % 360) + 360) % 360) || 360;
  const rwyNum = Math.round(normalized / 10) % 36 || 36;
  return String(rwyNum).padStart(2, "0");
}

/** Pick the runway heading with the lowest crosswind component. */
export function bestRunway(opts: {
  windDirTrue: number | "VRB" | null;
  speedKt: number;
  runwayHeadingsMag: number[];
  magneticVariationDeg?: number;
}): BestRunwayResult | null {
  if (!opts.runwayHeadingsMag.length) return null;
  let best: BestRunwayResult | null = null;
  for (const hdg of opts.runwayHeadingsMag) {
    const comp = windComponents({
      windDirTrue: opts.windDirTrue,
      speedKt: opts.speedKt,
      runwayHeadingMag: hdg,
      magneticVariationDeg: opts.magneticVariationDeg,
    });
    if (!best || comp.crosswindKt < best.crosswindKt) {
      best = { ...comp, label: formatRunwayLabel(hdg) };
    }
  }
  return best;
}
