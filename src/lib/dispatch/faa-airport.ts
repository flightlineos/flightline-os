/** Parses aviationweather.gov airport data (pure, unit-tested). */
export type FaaAirport = { icao: string; name: string; primaryRunwayHeading: number; magneticVariationDeg: number };

const titleCase = (s: string) => s.trim().toLowerCase().replace(/(^|[\s/-])([a-z])/g, (_, p, c) => p + c.toUpperCase());

export function parseFaaAirport(json: unknown, icao: string): FaaAirport | null {
  if (!Array.isArray(json)) return null;
  const a = json.find((x) => x && typeof x === "object" && String((x as { icaoId?: unknown }).icaoId).toUpperCase() === icao) as Record<string, unknown> | undefined;
  if (!a || !Array.isArray(a.runways)) return null;
  // Longest hard runway with a numbered end (skip helipads "H1" and water lanes "NE/SW").
  let best: { heading: number; length: number } | null = null;
  for (const r of a.runways as Record<string, unknown>[]) {
    const m = /^(\d{1,2})[LRC]?\//.exec(String(r.id ?? ""));
    if (!m) continue;
    const num = Number(m[1]);
    if (num < 1 || num > 36) continue;
    const length = Number(String(r.dimension ?? "").split("x")[0]) || 0;
    if (!best || length > best.length) best = { heading: num * 10, length };
  }
  if (!best) return null;
  const v = /^(\d{1,2})([EW])$/.exec(String(a.magdec ?? "").trim());
  const variation = v ? Number(v[1]) * (v[2] === "E" ? 1 : -1) : 0;
  return { icao, name: titleCase(String(a.name ?? `${icao} Airport`)).slice(0, 120), primaryRunwayHeading: best.heading, magneticVariationDeg: variation };
}
