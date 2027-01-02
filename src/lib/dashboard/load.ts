import "server-only";
import { loadBillingOverview } from "@/lib/billing/load";
import { addDays, todayInTz, zonedToUtcMs } from "@/lib/dispatch/time";
import { loadMaintenanceData } from "@/lib/maintenance/load";
import { allRows } from "@/lib/supabase/all-rows";
import { createServiceClient } from "@/lib/supabase/service";
import { checkSolo } from "@/lib/training/endorsements";
import { loadEndorsements, loadMedicalDates } from "@/lib/training/load";
import { isStalled } from "@/lib/training/stalled";
import { buildAttention, buildTotals, HISTORY_DAYS, inspectionAlert, type AttentionItem, type FlownRow, type Headline, type MoneyEntry, type WeekBar } from "./summary";

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export type TodayFlight = { id: string; startMs: number; endMs: number; type: "dual" | "solo" | "ground" | "sim"; status: "booked" | "checked_in"; studentName: string; cfiName: string | null; tail: string | null; weatherHold: boolean };
export type FleetRow = { id: string; tail: string; makeModel: string | null; status: "available" | "grounded" | "maintenance"; hours: number; billedCents: number; hoursTo100: number | null; openSquawks: number; alert: { tone: "red" | "amber"; text: string } | null };
export type InstructorRow = { id: string; name: string; hours: number; billedCents: number; upcoming: number };
export type CallRow = { id: string; name: string; daysSinceFlown: number | null };

export type DashboardData = {
  timezone: string; today: string;
  /** False until the first booking or check-in: a new school sees setup, not a page of zeros. */
  hasFlights: boolean; hasHistory: boolean;
  billed: Headline; collected: Headline; hours: Headline; flights: Headline; comparable: boolean; weeks: WeekBar[];
  owedCents: number; owing: { id: string; name: string; balanceCents: number }[]; owingCount: number;
  attention: AttentionItem[];
  todayFlights: TodayFlight[];
  weekAhead: { date: string; flights: number }[];
  fleet: FleetRow[]; instructors: InstructorRow[];
  toCall: CallRow[]; activeStudents: number;
};

/** Everything on the owner's dashboard. Every query is pinned to the caller's own school (locationId from the session). */
export async function loadDashboard(locationId: string): Promise<DashboardData> {
  const svc = createServiceClient();
  const [billing, maint] = await Promise.all([loadBillingOverview(locationId), loadMaintenanceData(svc, locationId, "admin")]);
  const timezone = maint.timezone, today = todayInTz(timezone), nowMs = Date.now();
  const sinceMs = zonedToUtcMs(addDays(today, -(HISTORY_DAYS + 3)), 0, 0, timezone), since = new Date(sinceMs).toISOString();
  const aheadMs = zonedToUtcMs(addDays(today, 7), 0, 0, timezone);

  const [people, ledger, checkins, reservations, first] = await Promise.all([
    allRows((a, b) => svc.from("people").select("id, full_name, role, active").eq("ghl_location_id", locationId).order("id").range(a, b)),
    allRows((a, b) => svc.from("ledger_entries").select("id, kind, line_key, checkin_id, amount_cents, voids_entry_id, external_ref, created_at").eq("ghl_location_id", locationId).gte("created_at", since).order("id").range(a, b)),
    allRows((a, b) => svc.from("checkins").select("id, reservation_id, hobbs_start, hobbs_end, cfi_minutes, created_at").eq("ghl_location_id", locationId).gte("created_at", since).order("id").range(a, b)),
    allRows((a, b) => svc.from("reservations").select("id, student_id, cfi_id, aircraft_id, flight_type, status, start_time, end_time, weather_hold").eq("ghl_location_id", locationId).in("status", ["booked", "checked_in"]).gte("start_time", since).order("id").range(a, b)),
    svc.from("checkins").select("created_at").eq("ghl_location_id", locationId).order("created_at").limit(1).maybeSingle(),
  ]);
  for (const [name, r] of [["people", people], ["ledger", ledger], ["checkins", checkins], ["reservations", reservations], ["first check-in", first]] as const) {
    if (r.error) throw new Error(`${name} read failed: ${r.error.message}`);
  }

  // A check-in entered late can belong to a flight from before the window.
  const resOf = new Map(reservations.data.map((r) => [String(r.id), r]));
  const missing = [...new Set(checkins.data.map((c) => String(c.reservation_id)).filter((id) => !resOf.has(id)))];
  for (let i = 0; i < missing.length; i += 100) {
    const { data } = await svc.from("reservations").select("id, student_id, cfi_id, aircraft_id, flight_type, status, start_time").eq("ghl_location_id", locationId).in("id", missing.slice(i, i + 100));
    for (const r of (data ?? []) as Row[]) resOf.set(String(r.id), r);
  }

  const money: MoneyEntry[] = ledger.data.map((e) => ({
    id: String(e.id), kind: e.kind as MoneyEntry["kind"], lineKey: str(e.line_key), checkinId: str(e.checkin_id), amountCents: Number(e.amount_cents),
    voidsEntryId: str(e.voids_entry_id), externalRef: str(e.external_ref), atMs: Date.parse(String(e.created_at)),
  }));
  const have = new Set(money.map((e) => e.id));
  const olderVoided = money.flatMap((e) => (e.voidsEntryId && !have.has(e.voidsEntryId) ? [e.voidsEntryId] : []));
  const voidedKinds = new Map<string, string>();
  for (let i = 0; i < olderVoided.length; i += 100) {
    const { data, error } = await svc.from("ledger_entries").select("id, kind").eq("ghl_location_id", locationId).in("id", olderVoided.slice(i, i + 100));
    if (error) throw new Error(`voided entries read failed: ${error.message}`);
    for (const e of (data ?? []) as Row[]) voidedKinds.set(String(e.id), String(e.kind));
  }
  const flown: FlownRow[] = checkins.data.map((c) => {
    const r = resOf.get(String(c.reservation_id));
    return {
      checkinId: String(c.id), atMs: Date.parse(String(c.created_at)), cfiMinutes: Number(c.cfi_minutes ?? 0),
      hobbsHours: c.hobbs_end !== null && c.hobbs_start !== null ? Math.max(0, Number(c.hobbs_end) - Number(c.hobbs_start)) : 0,
      aircraftId: str(r?.aircraft_id), cfiId: str(r?.cfi_id),
    };
  });
  const totals = buildTotals({ today, timezone, money, voidedKinds, flown, firstActivityMs: first.data ? Date.parse(String(first.data.created_at)) : null });

  // ---- schedule
  const nameOf = new Map(people.data.map((p) => [String(p.id), String(p.full_name)]));
  const aircraftNames = await svc.from("aircraft").select("id, tail_number").eq("ghl_location_id", locationId); // removed airplanes too
  const tailOf = new Map(((aircraftNames.data ?? []) as Row[]).map((a) => [String(a.id), String(a.tail_number)]));
  const rows = reservations.data.map((r) => {
    const startMs = Date.parse(String(r.start_time));
    return { r, id: String(r.id), startMs, endMs: Date.parse(String(r.end_time)), date: todayInTz(timezone, startMs), studentId: String(r.student_id), studentName: nameOf.get(String(r.student_id)) ?? "Unknown student", cfiId: str(r.cfi_id), booked: r.status === "booked" };
  }).sort((a, b) => a.startMs - b.startMs);
  const todayFlights: TodayFlight[] = rows.filter((x) => x.date === today).map((x) => ({
    id: x.id, startMs: x.startMs, endMs: x.endMs, type: x.r.flight_type as TodayFlight["type"], status: x.r.status as TodayFlight["status"], studentName: x.studentName,
    cfiName: x.cfiId ? nameOf.get(x.cfiId) ?? null : null, tail: x.r.aircraft_id ? tailOf.get(String(x.r.aircraft_id)) ?? null : null, weatherHold: !!x.r.weather_hold,
  }));
  const weekAhead = Array.from({ length: 7 }, (_, i) => { const date = addDays(today, i); return { date, flights: rows.filter((x) => x.date === date).length }; });
  const upcoming = rows.filter((x) => x.booked && x.startMs >= nowMs && x.startMs < aheadMs);

  // ---- students: who's drifting away, and whose solo paperwork needs a look
  const students = people.data.filter((p) => p.role === "student" && p.active).map((p) => ({ id: String(p.id), name: String(p.full_name) }));
  const ids = students.map((s) => s.id);
  const lastOf = new Map<string, string>(), nextOf = new Map<string, string>();
  for (const x of rows) {
    if (!x.booked) lastOf.set(x.studentId, x.date);
    else if (x.startMs >= nowMs && !nextOf.has(x.studentId)) nextOf.set(x.studentId, x.date);
  }
  const daysSince = (d: string) => Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / 86_400_000);
  const toCall: CallRow[] = students.map((s) => ({ ...s, daysSinceFlown: lastOf.has(s.id) ? daysSince(lastOf.get(s.id)!) : null, nextBooked: nextOf.get(s.id) ?? null }))
    .filter(isStalled)
    // Flown recently enough to win back first, then the ones with no recent flight at all.
    .sort((a, b) => (a.daysSinceFlown ?? 9999) - (b.daysSinceFlown ?? 9999) || a.name.localeCompare(b.name))
    .map(({ id, name, daysSinceFlown }) => ({ id, name, daysSinceFlown }));

  const blockedSolos: { date: string; studentName: string }[] = [];
  const expiringStudents: string[] = [];
  try {
    const [endorsements, medical] = await Promise.all([loadEndorsements(locationId, ids.length ? ids : []), loadMedicalDates(locationId, ids)]);
    const check = (id: string, studentName: string, date: string) => checkSolo({ studentName, endorsements: endorsements.filter((e) => e.studentId === id), medicalExpiresAt: medical.get(id) ?? null, date, today });
    for (const x of upcoming) if (x.r.flight_type === "solo" && check(x.studentId, x.studentName, x.date).block) blockedSolos.push({ date: x.date, studentName: x.studentName });
    for (const s of students) { const c = check(s.id, s.name, today); if (c.solo.state === "soon" || c.medical.state === "soon") expiringStudents.push(s.name); }
  } catch (e) {
    console.error("[dashboard] solo checks failed", e); // the rest of the page still works
  }

  const checks = maint.aircraft.map((a) => ({ ...a, hoursTo100: a.isForHire ? a.hoursTo100 : null }));
  const attention = buildAttention({
    fleet: checks, unbilled: billing.unbilled.length, blockedSolos, expiringStudents,
    waiting: rows.filter((x) => x.booked && x.endMs < nowMs).map((x) => ({ date: x.date, studentName: x.studentName })),
  });
  const owing = billing.students.filter((s) => s.balanceCents > 0);

  return {
    timezone, today, hasFlights: rows.length > 0 || !!first.data, hasHistory: !!first.data || money.length > 0,
    billed: totals.billed, collected: totals.collected, hours: totals.hours, flights: totals.flights, comparable: totals.comparable, weeks: totals.weeks,
    owedCents: billing.totalOwedCents, owing: owing.slice(0, 5).map(({ id, name, balanceCents }) => ({ id, name, balanceCents })), owingCount: owing.length,
    attention, todayFlights, weekAhead,
    fleet: checks.map((a) => ({
      id: a.id, tail: a.tail, makeModel: a.makeModel, status: a.status, hours: totals.byAircraft.get(a.id)?.hours ?? 0, billedCents: totals.byAircraft.get(a.id)?.billedCents ?? 0,
      hoursTo100: a.hoursTo100, openSquawks: a.openSquawksCount, alert: inspectionAlert(a),
    })).sort((a, b) => b.hours - a.hours || a.tail.localeCompare(b.tail)),
    instructors: people.data.filter((p) => p.role === "cfi" && p.active).map((p) => ({
      id: String(p.id), name: String(p.full_name), hours: totals.byInstructor.get(String(p.id))?.hours ?? 0, billedCents: totals.byInstructor.get(String(p.id))?.billedCents ?? 0,
      upcoming: upcoming.filter((x) => x.cfiId === String(p.id)).length,
    })).sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name)),
    toCall, activeStudents: students.length,
  };
}
