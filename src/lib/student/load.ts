import type { SupabaseClient } from "@supabase/supabase-js";
import type { CheckInTarget } from "@/lib/checkin/types";
import type { PersonLite } from "@/lib/dispatch/types";
import type { BusySlot } from "./availability";

type Row = Record<string, unknown>;

export type MyFlight = {
  id: string;
  flightType: CheckInTarget["flightType"];
  status: "booked" | "checked_in";
  startMs: number;
  endMs: number;
  tail: string | null;
  cfiName: string | null;
  weatherFlag: "green" | "yellow" | "red";
  weatherStatus: "evaluated" | "partial" | "no_data" | null;
  weatherHold: boolean;
  hasAircraft: boolean;
  /** Present only for a booked solo flight, the one thing a student may check in. */
  target: CheckInTarget | null;
};
export type BookableAircraft = { id: string; tail: string; makeModel: string | null; available: boolean };
export type MyFlightsData = {
  timezone: string; nowMs: number; name: string;
  upcoming: MyFlight[]; recent: MyFlight[];
  aircraft: BookableAircraft[]; cfis: PersonLite[]; busy: BusySlot[];
};

/** All reads use the tenant client; RLS limits reservations/check-ins to this student's own rows. */
export async function loadMyFlights(supabase: SupabaseClient, locationId: string, ghlUserId: string): Promise<MyFlightsData | null> {
  const me = await supabase.from("people").select("id, full_name").eq("ghl_location_id", locationId).eq("ghl_user_id", ghlUserId).eq("role", "student").maybeSingle();
  if (me.error) throw new Error(`profile read failed: ${me.error.message}`);
  if (!me.data) return null;
  const meId = String((me.data as Row).id);

  const now = Date.now();
  const [loc, rs, done, ac, pe, busy] = await Promise.all([
    supabase.from("locations").select("timezone").eq("ghl_location_id", locationId).maybeSingle(),
    supabase.from("reservations").select("*").eq("ghl_location_id", locationId).eq("student_id", meId).eq("status", "booked").order("start_time").limit(50),
    supabase.from("reservations").select("*").eq("ghl_location_id", locationId).eq("student_id", meId).eq("status", "checked_in").order("start_time", { ascending: false }).limit(5),
    supabase.from("aircraft").select("id, tail_number, make_model, status, current_hobbs, current_tach").eq("ghl_location_id", locationId).order("tail_number"),
    supabase.from("people").select("id, full_name, role, active").eq("ghl_location_id", locationId),
    supabase.rpc("student_availability", { p_from: new Date(now).toISOString(), p_to: new Date(now + 90 * 86_400_000).toISOString() }),
  ]);
  for (const [n, r] of [["location", loc], ["reservations", rs], ["history", done], ["aircraft", ac], ["people", pe], ["availability", busy]] as const)
    if (r.error) throw new Error(`${n} read failed: ${r.error.message}`);

  const timezone = (loc.data as Row | null)?.timezone ? String((loc.data as Row).timezone) : "America/Chicago";
  const aircraftRows = (ac.data ?? []) as Row[];
  const aircraftById = new Map(aircraftRows.map((a) => [String(a.id), a]));
  const people = (pe.data ?? []) as Row[];
  const nameOf = new Map(people.map((p) => [String(p.id), String(p.full_name)]));

  const map = (r: Row): MyFlight => {
    const a = r.aircraft_id ? aircraftById.get(String(r.aircraft_id)) : undefined;
    const detail = (r.weather_detail ?? null) as Row | null;
    const st = detail?.status;
    const flightType = r.flight_type as MyFlight["flightType"];
    const status = r.status as MyFlight["status"];
    const base = {
      reservationId: String(r.id), flightType, studentName: String((me.data as Row).full_name),
      cfiName: r.cfi_id ? nameOf.get(String(r.cfi_id)) ?? null : null, tail: a ? String(a.tail_number) : null,
      aircraft: a ? { id: String(a.id), currentHobbs: Number(a.current_hobbs), currentTach: Number(a.current_tach) } : null,
      startMs: Date.parse(String(r.start_time)), endMs: Date.parse(String(r.end_time)),
      estimatedTachHours: r.estimated_tach_hours == null ? null : Number(r.estimated_tach_hours),
    } satisfies CheckInTarget;
    return {
      id: base.reservationId, flightType, status, startMs: base.startMs, endMs: base.endMs, tail: base.tail, cfiName: base.cfiName,
      weatherFlag: r.weather_flag as MyFlight["weatherFlag"], weatherHold: !!r.weather_hold,
      weatherStatus: st === "evaluated" || st === "partial" || st === "no_data" ? st : null,
      hasAircraft: !!a,
      target: status === "booked" && flightType === "solo" && a ? base : null,
    };
  };

  return {
    timezone, nowMs: now, name: String((me.data as Row).full_name),
    upcoming: ((rs.data ?? []) as Row[]).map(map), recent: ((done.data ?? []) as Row[]).map(map),
    aircraft: aircraftRows.map((a) => ({ id: String(a.id), tail: String(a.tail_number), makeModel: (a.make_model as string | null) ?? null, available: a.status === "available" })),
    cfis: people.filter((p) => p.role === "cfi").map((p) => ({ id: String(p.id), name: String(p.full_name), active: !!p.active })),
    busy: ((busy.data ?? []) as Row[]).map((b) => ({
      aircraftId: (b.aircraft_id as string | null) ?? null, cfiId: (b.cfi_id as string | null) ?? null,
      startMs: Date.parse(String(b.start_time)), endMs: Date.parse(String(b.end_time)),
    })),
  };
}
