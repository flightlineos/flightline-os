import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getStationWeather, type StationWeather } from "./cache";
import { evaluateWindow } from "./evaluate";
import { resolveMinimums, type StudentLimits } from "./minimums";
import type { Evaluation, WeatherFlag } from "./types";

type ResRow = {
  id: string;
  aircraft_id: string | null;
  student_id: string;
  departure_airport_id: string | null;
  start_time: string;
  end_time: string;
  weather_flag: WeatherFlag;
  weather_detail: { signature?: string } | null;
};
type AirportRow = {
  id: string;
  icao_airport_code: string;
  primary_runway_heading: number;
  magnetic_variation_deg?: number | null; // added by schema.step3.sql; tolerated if absent
  is_home_base: boolean;
};
type PersonRow = StudentLimits & { id: string };

export type ReservationWeatherResult = {
  reservationId: string;
  icao: string | null;
  flag: WeatherFlag | null;
  status: Evaluation["status"] | "no_airport";
  changed: boolean;
};

const signature = (ev: Evaluation) =>
  JSON.stringify([ev.flag, ev.status, ev.reasons.map((r) => [r.metric, r.severity, r.text])]);

export type Scope = { reservationIds: string[] } | { fromIso?: string; hours: number };

/**
 * Evaluate booked flights (ground/sim have no aircraft and are skipped) against live weather and
 * persist reservations.weather_flag / weather_detail. NEVER cancels or fires a webhook: dispatchers do
 * that explicitly ("Trigger Weather Hold", Step 4). Writes only when the verdict changed so
 * reservations.updated_at isn't churned on every grid refresh.
 */
export async function evaluateReservations(
  supabase: SupabaseClient,
  locationId: string,
  scope: Scope,
  nowMs: number = Date.now(),
): Promise<ReservationWeatherResult[]> {
  let q = supabase
    .from("reservations")
    .select("id, aircraft_id, student_id, departure_airport_id, start_time, end_time, weather_flag, weather_detail")
    .eq("ghl_location_id", locationId)
    .eq("status", "booked")
    .not("aircraft_id", "is", null);

  if ("reservationIds" in scope) {
    q = q.in("id", scope.reservationIds);
  } else {
    const from = scope.fromIso ?? new Date(nowMs).toISOString();
    const to = new Date(new Date(from).getTime() + scope.hours * 3600_000).toISOString();
    q = q.gte("end_time", from).lte("start_time", to);
  }
  const { data: resData, error } = await q;
  if (error) throw new Error(`reservations read failed: ${error.message}`);
  const reservations = (resData ?? []) as ResRow[];
  if (reservations.length === 0) return [];

  const [ap, pe] = await Promise.all([
    supabase.from("airports").select("*").eq("ghl_location_id", locationId),
    supabase
      .from("people")
      .select("id, stage, max_wind_kts, max_crosswind_kts, min_ceiling_ft, min_visibility_sm")
      .eq("ghl_location_id", locationId)
      .in("id", [...new Set(reservations.map((r) => r.student_id))]),
  ]);
  if (ap.error) throw new Error(`airports read failed: ${ap.error.message}`);
  if (pe.error) throw new Error(`people read failed: ${pe.error.message}`);

  const airports = new Map((ap.data as AirportRow[]).map((a) => [a.id, a]));
  const home = (ap.data as AirportRow[]).find((a) => a.is_home_base) ?? null;
  const people = new Map((pe.data as PersonRow[]).map((p) => [p.id, p]));

  const airportFor = (r: ResRow) => (r.departure_airport_id ? airports.get(r.departure_airport_id) : undefined) ?? home;
  const stations = [...new Set(reservations.map((r) => airportFor(r)?.icao_airport_code).filter((x): x is string => !!x))];
  const wx = await getStationWeather(supabase, locationId, stations);

  const nowSec = Math.floor(nowMs / 1000);
  const results = await Promise.all(
    reservations.map(async (r): Promise<ReservationWeatherResult> => {
      const a = airportFor(r);
      if (!a) return { reservationId: r.id, icao: null, flag: null, status: "no_airport", changed: false };

      const student = people.get(r.student_id);
      const w: StationWeather | undefined = wx.get(a.icao_airport_code);
      const ev = evaluateWindow({
        startSec: Math.floor(new Date(r.start_time).getTime() / 1000),
        endSec: Math.floor(new Date(r.end_time).getTime() / 1000),
        nowSec,
        minimums: resolveMinimums(student ?? { stage: null, max_wind_kts: null, max_crosswind_kts: null, min_ceiling_ft: null, min_visibility_sm: null }),
        runwayHeadingMag: a.primary_runway_heading,
        magneticVariationDeg: Number(a.magnetic_variation_deg ?? 0),
        metar: w?.metar ?? null,
        taf: w?.taf ?? null,
      });

      const sig = signature(ev);
      if (r.weather_detail?.signature === sig) {
        return { reservationId: r.id, icao: a.icao_airport_code, flag: ev.flag, status: ev.status, changed: false };
      }

      const detail = {
        signature: sig,
        status: ev.status,
        flag: ev.flag,
        station: a.icao_airport_code,
        stale: w?.stale ?? false,
        fetchedAt: w?.fetchedAt ?? null,
        reasons: ev.reasons.slice(0, 6),
        notes: ev.notes,
        minimums: ev.minimums,
        runwayHeadingMag: ev.runwayHeadingMag,
        evaluatedAt: ev.evaluatedAt,
      };
      const patch: Record<string, unknown> = { weather_detail: detail };
      if (ev.flag) patch.weather_flag = ev.flag; // no data => leave the existing flag alone (never invent "green")
      const { error: upErr } = await supabase.from("reservations").update(patch).eq("id", r.id).eq("ghl_location_id", locationId);
      if (upErr) console.error("[weather] flag update failed", r.id, upErr.message);
      return { reservationId: r.id, icao: a.icao_airport_code, flag: ev.flag, status: ev.status, changed: !upErr };
    }),
  );
  return results;
}
