import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GRID } from "./grid";
import { gridRange, isDateStr, todayInTz } from "./time";
import type { AircraftLite, AirportLite, DispatchData, PersonLite, ReservationLite, WeatherReasonLite } from "./types";

type Row = Record<string, unknown>;

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

function daysBetweenDates(fromDateStr: string, dueDateRaw: unknown): number | null {
  if (typeof dueDateRaw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dueDateRaw)) return null;
  const [fy, fm, fd] = fromDateStr.split("-").map(Number);
  const [dy, dm, dd] = dueDateRaw.split("-").map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const dueUtc = Date.UTC(dy, dm - 1, dd);
  return Math.round((dueUtc - fromUtc) / 86_400_000);
}

function mapReasons(detail: Row | null): { reasons: WeatherReasonLite[]; notes: string[] } {
  const reasons = Array.isArray(detail?.reasons)
    ? (detail!.reasons as Row[])
        .filter((r) => r.severity === "yellow" || r.severity === "red")
        .map((r) => ({ severity: r.severity as "yellow" | "red", text: String(r.text ?? ""), source: String(r.source ?? ""), label: String(r.label ?? "") }))
    : [];
  const notes = Array.isArray(detail?.notes) ? (detail!.notes as unknown[]).map(String) : [];
  return { reasons, notes };
}

/** Everything the dispatch grid needs for one school-local day. Tenant client only (RLS enforced). */
export async function loadDispatchData(
  supabase: SupabaseClient, locationId: string, dateParam: string | undefined, viewerRole: DispatchData["viewerRole"],
): Promise<DispatchData> {
  const loc = await supabase.from("locations").select("timezone, ghl_webhook_url").eq("ghl_location_id", locationId).maybeSingle();
  if (loc.error) throw new Error(`location read failed: ${loc.error.message}`);
  const timezone = (loc.data as Row | null)?.timezone ? String((loc.data as Row).timezone) : "America/Chicago";
  const webhookConfigured = !!(loc.data as Row | null)?.ghl_webhook_url;

  const today = todayInTz(timezone);
  const date = isDateStr(dateParam) ? dateParam : today;
  const { startMs, endMs } = gridRange(date, timezone, GRID.startHour, GRID.endHour);

  const [ap, ac, pe, rs] = await Promise.all([
    supabase.from("airports").select("*").eq("ghl_location_id", locationId),
    supabase.from("aircraft").select("*").eq("ghl_location_id", locationId),
    supabase.from("people").select("id, full_name, role, active").eq("ghl_location_id", locationId),
    supabase
      .from("reservations")
      .select("*")
      .eq("ghl_location_id", locationId)
      .in("status", ["booked", "checked_in"])
      .lt("start_time", new Date(endMs).toISOString())
      .gt("end_time", new Date(startMs).toISOString())
      .order("start_time"),
  ]);
  for (const [name, r] of [["airports", ap], ["aircraft", ac], ["people", pe], ["reservations", rs]] as const) {
    if (r.error) throw new Error(`${name} read failed: ${r.error.message}`);
  }

  const people = (pe.data ?? []) as Row[];
  const nameOf = new Map(people.map((p) => [String(p.id), String(p.full_name)]));
  const toPerson = (p: Row): PersonLite => ({ id: String(p.id), name: String(p.full_name), active: !!p.active });

  const airports: AirportLite[] = ((ap.data ?? []) as Row[]).map((a) => ({
    id: String(a.id),
    icao: String(a.icao_airport_code),
    isHome: !!a.is_home_base,
    runwayHeadings: Array.isArray(a.runway_headings) && a.runway_headings.length ? (a.runway_headings as number[]).map(Number) : [Number(a.primary_runway_heading)],
    magneticVariationDeg: Number(a.magnetic_variation_deg ?? 0),
  }));
  const icaoOf = new Map(airports.map((a) => [a.id, a.icao]));

  const aircraftRows = (ac.data ?? []) as Row[];
  const aircraft: AircraftLite[] = aircraftRows.map((a) => {
    const next = num(a.next_100hr_tach);
    return {
      id: String(a.id), tail: String(a.tail_number), makeModel: (a.make_model as string | null) ?? null,
      status: a.status as AircraftLite["status"], groundedReason: (a.grounded_reason as string | null) ?? null,
      isForHire: !!a.is_for_hire,
      currentHobbs: Number(a.current_hobbs ?? 0), currentTach: Number(a.current_tach ?? 0),
      hoursTo100: next === null ? null : Math.round((next - Number(a.current_tach)) * 10) / 10,
      daysToAnnual: daysBetweenDates(today, a.annual_due_date),
      daysToElt: daysBetweenDates(today, a.elt_due_date),
      daysToTransponder: daysBetweenDates(today, a.transponder_due_date),
    };
  });
  const tailOf = new Map(aircraft.map((a) => [a.id, a.tail]));

  const reservations: ReservationLite[] = ((rs.data ?? []) as Row[]).map((r) => {
    const detail = (r.weather_detail ?? null) as Row | null;
    const st = detail?.status;
    const { reasons, notes } = mapReasons(detail);
    return {
      id: String(r.id),
      flightType: r.flight_type as ReservationLite["flightType"],
      status: r.status as ReservationLite["status"],
      aircraftId: (r.aircraft_id as string | null) ?? null,
      cfiId: (r.cfi_id as string | null) ?? null,
      studentId: String(r.student_id),
      studentName: nameOf.get(String(r.student_id)) ?? "Unknown student",
      cfiName: r.cfi_id ? nameOf.get(String(r.cfi_id)) ?? null : null,
      tail: r.aircraft_id ? tailOf.get(String(r.aircraft_id)) ?? null : null,
      departureAirportId: (r.departure_airport_id as string | null) ?? null,
      icao: r.departure_airport_id ? icaoOf.get(String(r.departure_airport_id)) ?? null : null,
      startMs: Date.parse(String(r.start_time)),
      endMs: Date.parse(String(r.end_time)),
      estimatedTachHours: num(r.estimated_tach_hours),
      soloSupervision: !!r.solo_supervision,
      notes: (r.notes as string | null) ?? null,
      weatherFlag: r.weather_flag as ReservationLite["weatherFlag"],
      weatherHold: !!r.weather_hold,
      weatherStatus: st === "evaluated" || st === "partial" || st === "no_data" ? st : null,
      weatherStale: !!detail?.stale,
      weatherEvaluatedAt: (detail?.evaluatedAt as string | undefined) ?? null,
      weatherReasons: reasons,
      weatherNotes: notes,
    };
  });

  return {
    date, timezone, gridStartMs: startMs, gridEndMs: endMs, startHour: GRID.startHour, endHour: GRID.endHour,
    isToday: date === today, viewerRole, webhookConfigured, airports, aircraft,
    cfis: people.filter((p) => p.role === "cfi").map(toPerson),
    students: people.filter((p) => p.role === "student").map(toPerson),
    reservations,
  };
}
