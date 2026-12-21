import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GRID } from "./grid";
import { gridRange, isDateStr, todayInTz } from "./time";
import { soloChecksForFlights } from "@/lib/training/load";
import { debriefsForBoard } from "@/lib/training/debrief-load";
import { loadFlightTimes } from "@/lib/training/progress-load";
import type { AircraftLite, AirportLite, DispatchData, PersonLite, ReservationLite } from "./types";
import { after } from "next/server";
import { loadBusy, refreshStaleBusy } from "@/lib/calendar/sync";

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
    supabase.from("people").select("*").eq("ghl_location_id", locationId),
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
  const toInstructor = (p: Row): PersonLite => ({ ...toPerson(p), flightRateCents: num(p.flight_rate_cents), groundRateCents: num(p.ground_rate_cents) });

  const airports: AirportLite[] = ((ap.data ?? []) as Row[]).map((a) => ({
    id: String(a.id),
    icao: String(a.icao_airport_code),
    isHome: !!a.is_home_base,
    runwayHeadings: Array.isArray(a.runway_headings) && a.runway_headings.length ? (a.runway_headings as number[]).map(Number) : [Number(a.primary_runway_heading)],
    magneticVariationDeg: Number(a.magnetic_variation_deg ?? 0),
  }));
  const icaoOf = new Map(airports.map((a) => [a.id, a.icao]));

  const aircraftRows = (ac.data ?? []) as Row[];
  // Removed airplanes are off the board, but past flights still show their tail number.
  const aircraft: AircraftLite[] = aircraftRows.filter((a) => !a.retired_at).map((a) => {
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
      hourlyRateCents: num(a.hourly_rate_cents),
      billingBasis: a.billing_basis === "tach" ? "tach" : "hobbs",
      fuelBilling: a.fuel_billing === "dry" ? "dry" : "wet",
      fuelPriceCentsPerGal: num(a.fuel_price_cents_per_gal),
    };
  });
  const tailOf = new Map(aircraftRows.map((a) => [String(a.id), String(a.tail_number)]));

  const reservations: ReservationLite[] = ((rs.data ?? []) as Row[]).map((r) => {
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
      weatherHold: !!r.weather_hold,
    };
  });

  const solos = reservations.filter((r) => r.flightType === "solo" && r.status === "booked");
  const flownIds = reservations.filter((r) => r.status === "checked_in" && r.aircraftId).map((r) => r.id);
  const cfiIds = people.filter((p) => p.role === "cfi").map((p) => String(p.id));
  const [checks, notes, times, cfiBusy] = await Promise.all([
    soloChecksForFlights(locationId, timezone, solos),
    debriefsForBoard(locationId, reservations.map((r) => ({ id: r.id, studentId: r.studentId, status: r.status, date: todayInTz(timezone, r.startMs) }))),
    loadFlightTimes(locationId, flownIds).catch((e) => { console.error("[training] flight times read failed", e); return {} as Record<string, never>; }),
    loadBusy(locationId, cfiIds, startMs, endMs),
  ]);
  // Re-read instructors' outside calendars that are over an hour old, after this page is sent.
  try { after(() => refreshStaleBusy({ locationId, maxAgeMin: 60, limit: 5 })); } catch {}
  for (const r of reservations) {
    r.debrief = notes.own[r.id] ?? null;
    r.lastLesson = notes.last[r.id] ?? null;
    r.flightTime = times[r.id] ?? null;
  }
  for (const r of solos) {
    const c = checks[r.id];
    if (c && c.warnings.length) r.soloAlert = { block: !!c.block, text: c.warnings.join(" · ") };
  }

  return {
    date, timezone, gridStartMs: startMs, gridEndMs: endMs, startHour: GRID.startHour, endHour: GRID.endHour,
    isToday: date === today, viewerRole, webhookConfigured, airports, aircraft,
    cfis: people.filter((p) => p.role === "cfi").map(toInstructor),
    students: people.filter((p) => p.role === "student").map(toPerson),
    reservations,
    cfiBusy,
  };
}
