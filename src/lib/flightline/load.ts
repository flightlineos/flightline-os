import type { SupabaseClient } from "@supabase/supabase-js";
import type { CheckInTarget } from "@/lib/checkin/types";
import { addDays, todayInTz, zonedToUtcMs } from "@/lib/dispatch/time";

type Row = Record<string, unknown>;
export type FlightLineItem = CheckInTarget & { status: "booked" | "checked_in" };
export type FlightLineData = { timezone: string; date: string; nowMs: number; items: FlightLineItem[] };

/** Today's flights for the person on the ramp. Tenant client + explicit location filter on every query. */
export async function loadFlightLine(supabase: SupabaseClient, locationId: string): Promise<FlightLineData> {
  const loc = await supabase.from("locations").select("timezone").eq("ghl_location_id", locationId).maybeSingle();
  if (loc.error) throw new Error(`location read failed: ${loc.error.message}`);
  const timezone = (loc.data as Row | null)?.timezone ? String((loc.data as Row).timezone) : "America/Chicago";
  const date = todayInTz(timezone);
  const from = zonedToUtcMs(date, 0, 0, timezone);
  const to = zonedToUtcMs(addDays(date, 1), 0, 0, timezone);

  const [rs, ac, pe] = await Promise.all([
    supabase.from("reservations").select("*").eq("ghl_location_id", locationId).in("status", ["booked", "checked_in"])
      .lt("start_time", new Date(to).toISOString()).gt("end_time", new Date(from).toISOString()).order("start_time"),
    supabase.from("aircraft").select("id, tail_number, current_hobbs, current_tach").eq("ghl_location_id", locationId),
    supabase.from("people").select("id, full_name").eq("ghl_location_id", locationId),
  ]);
  for (const [n, r] of [["reservations", rs], ["aircraft", ac], ["people", pe]] as const) if (r.error) throw new Error(`${n} read failed: ${r.error.message}`);

  const aircraft = new Map(((ac.data ?? []) as Row[]).map((a) => [String(a.id), a]));
  const names = new Map(((pe.data ?? []) as Row[]).map((p) => [String(p.id), String(p.full_name)]));

  const items = ((rs.data ?? []) as Row[]).map((r): FlightLineItem => {
    const a = r.aircraft_id ? aircraft.get(String(r.aircraft_id)) : undefined;
    return {
      reservationId: String(r.id),
      flightType: r.flight_type as CheckInTarget["flightType"],
      status: r.status as FlightLineItem["status"],
      studentName: names.get(String(r.student_id)) ?? "Unknown student",
      cfiName: r.cfi_id ? names.get(String(r.cfi_id)) ?? null : null,
      tail: a ? String(a.tail_number) : null,
      aircraft: a ? { id: String(a.id), currentHobbs: Number(a.current_hobbs), currentTach: Number(a.current_tach) } : null,
      startMs: Date.parse(String(r.start_time)),
      endMs: Date.parse(String(r.end_time)),
      estimatedTachHours: r.estimated_tach_hours == null ? null : Number(r.estimated_tach_hours),
    };
  });
  return { timezone, date, nowMs: Date.now(), items };
}
