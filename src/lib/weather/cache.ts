import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAwc } from "./fetch";
import type { Metar, Taf } from "./types";

export const WEATHER_TTL_MS = 5 * 60 * 1000;
/** If the FAA is unreachable, serve cache up to this old (flagged stale) rather than showing nothing. */
export const WEATHER_STALE_OK_MS = 60 * 60 * 1000;

export type StationWeather = {
  icao: string;
  metar: Metar | null;
  taf: Taf | null;
  fetchedAt: string;
  stale: boolean;
};

type Row = { icao_airport_code: string; metar: unknown; taf: unknown; fetched_at: string };

const isMetar = (v: unknown): v is Metar => !!v && typeof (v as Metar).obsTime === "number" && !!(v as Metar).cond;
const isTaf = (v: unknown): v is Taf => !!v && Array.isArray((v as Taf).groups);

// In-process single-flight so a dispatch-grid load doesn't fire N identical FAA calls.
const inflight = new Map<string, ReturnType<typeof fetchAwc>>();
function fetchOnce(ids: string[]) {
  const key = [...ids].sort().join(",");
  let p = inflight.get(key);
  if (!p) {
    p = fetchAwc(ids).finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

/**
 * Per-station weather with a 5-minute Supabase cache (per tenant, as agreed).
 * Stations with no METAR/TAF are cached too (as nulls) so non-reporting fields don't hit the FAA every request.
 * Never throws for FAA failures: stations that can't be served are simply absent from the map (=> "no_data").
 */
export async function getStationWeather(
  supabase: SupabaseClient,
  locationId: string,
  icaos: string[],
): Promise<Map<string, StationWeather>> {
  const ids = [...new Set(icaos.map((i) => i.toUpperCase()))];
  const out = new Map<string, StationWeather>();
  if (ids.length === 0) return out;

  const { data, error } = await supabase
    .from("weather_cache")
    .select("icao_airport_code, metar, taf, fetched_at")
    .eq("ghl_location_id", locationId)
    .in("icao_airport_code", ids);
  if (error) console.error("[weather] cache read failed", error.message);

  const cached = new Map<string, Row>((data as Row[] | null)?.map((r) => [r.icao_airport_code, r]) ?? []);
  const now = Date.now();
  const toRefresh: string[] = [];

  const toStation = (r: Row, stale: boolean): StationWeather => ({
    icao: r.icao_airport_code,
    metar: isMetar(r.metar) ? r.metar : null,
    taf: isTaf(r.taf) ? r.taf : null,
    fetchedAt: r.fetched_at,
    stale,
  });

  for (const id of ids) {
    const row = cached.get(id);
    if (row && now - new Date(row.fetched_at).getTime() < WEATHER_TTL_MS) out.set(id, toStation(row, false));
    else toRefresh.push(id);
  }
  if (toRefresh.length === 0) return out;

  try {
    const { metars, tafs } = await fetchOnce(toRefresh);
    const fetchedAt = new Date().toISOString();
    const rows = toRefresh.map((id) => ({
      ghl_location_id: locationId,
      icao_airport_code: id,
      metar: metars.find((m) => m.icao === id) ?? null,
      taf: tafs.find((t) => t.icao === id) ?? null,
      fetched_at: fetchedAt,
    }));
    const up = await supabase.from("weather_cache").upsert(rows, { onConflict: "ghl_location_id,icao_airport_code" });
    if (up.error) console.error("[weather] cache write failed", up.error.message);
    for (const r of rows) out.set(r.icao_airport_code, { icao: r.icao_airport_code, metar: r.metar, taf: r.taf, fetchedAt, stale: false });
  } catch (e) {
    console.error("[weather] FAA fetch failed", e instanceof Error ? e.message : e);
    for (const id of toRefresh) {
      const row = cached.get(id);
      if (row && now - new Date(row.fetched_at).getTime() < WEATHER_STALE_OK_MS) out.set(id, toStation(row, true));
    }
  }
  return out;
}
