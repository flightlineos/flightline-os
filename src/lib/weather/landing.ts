// Turns the /api/weather/local?icao= response into the landing page's weather tiles.
// Pure (no server/client APIs) so it can be unit-tested. Never invents values: anything the
// observation doesn't report is shown as "Not reported", and no observation returns null.
import { flightCategory, windText, type FlightCategory } from "./category";
import type { Metar } from "./types";

export type LandingWeather = {
  station: string;
  flightCategory: FlightCategory;
  rawMetar: string;
  wind: string;
  visibility: string;
  ceiling: string;
  tempDew: string;
};

const NR = "Not reported";

function tempDewFromRaw(raw: string): string {
  const m = / (M?\d{2})\/(M?\d{2})? /.exec(` ${raw} `);
  if (!m) return NR;
  const c = (v: string) => `${v.startsWith("M") ? "-" : ""}${Number(v.replace("M", ""))}°C`;
  return m[2] ? `${c(m[1])} / ${c(m[2])}` : `${c(m[1])} / ${NR.toLowerCase()}`;
}

export function toLandingWeather(icao: string, body: unknown): LandingWeather | null {
  const metar = (body as { station?: { wx?: { metar?: Metar | null } | null } } | null)?.station?.wx?.metar;
  if (!metar?.raw) return null;
  const { cond } = metar;
  const ceiling = !cond.ceilingKnown ? NR : cond.ceilingFt == null ? "No ceiling" : `${cond.ceilingFt.toLocaleString("en-US")} ft`;
  return {
    station: metar.icao || icao,
    flightCategory: flightCategory(cond.visibSm, cond.ceilingKnown ? cond.ceilingFt : null),
    rawMetar: metar.raw,
    wind: cond.wspd == null ? NR : windText(cond),
    visibility: cond.visibSm == null ? NR : `${cond.visibSm} SM`,
    ceiling,
    tempDew: tempDewFromRaw(metar.raw),
  };
}
