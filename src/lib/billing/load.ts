import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { allRows } from "@/lib/supabase/all-rows";
import type { BillingBasis, FuelBilling } from "./pricing";
import { getAutopayInfo, type AutopayInfo } from "@/lib/payments/autopay";

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

export type LedgerEntry = {
  id: string;
  studentId: string;
  kind: "charge" | "payment" | "adjustment";
  lineKey: string | null;
  description: string;
  amountCents: number;
  method: string | null;
  reason: string | null;
  reservationId: string | null;
  voidsEntryId: string | null;
  /** true when a later entry reverses this one. */
  voided: boolean;
  createdAtMs: number;
};

export type StudentBalance = { id: string; name: string; active: boolean; balanceCents: number; lastActivityMs: number | null };
export type UnbilledFlight = { checkinId: string; reservationId: string; studentName: string; tail: string | null; checkedInAtMs: number; reason: string };
export type AircraftRateRow = { id: string; tail: string; hourlyRateCents: number | null; billingBasis: BillingBasis; fuelBilling: FuelBilling; fuelPriceCentsPerGal: number | null };
export type InstructorRateRow = { id: string; name: string; flightRateCents: number | null; groundRateCents: number | null };

export type BillingOverview = {
  /** false until the billing migration has been run. */
  ready: boolean;
  timezone: string;
  students: StudentBalance[];
  totalOwedCents: number;
  unbilled: UnbilledFlight[];
  aircraft: AircraftRateRow[];
  instructors: InstructorRateRow[];
};

function mapEntries(rows: Row[]): LedgerEntry[] {
  const voided = new Set(rows.map((r) => r.voids_entry_id).filter(Boolean).map(String));
  return rows.map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    kind: r.kind as LedgerEntry["kind"],
    lineKey: (r.line_key as string | null) ?? null,
    description: String(r.description),
    amountCents: Number(r.amount_cents),
    method: (r.method as string | null) ?? null,
    reason: (r.reason as string | null) ?? null,
    reservationId: (r.reservation_id as string | null) ?? null,
    voidsEntryId: (r.voids_entry_id as string | null) ?? null,
    voided: voided.has(String(r.id)),
    createdAtMs: Date.parse(String(r.created_at)),
  }));
}

async function timezoneOf(locationId: string): Promise<string> {
  const { data } = await createServiceClient().from("locations").select("timezone").eq("ghl_location_id", locationId).maybeSingle();
  return (data?.timezone as string | undefined) || "America/Chicago";
}

/** Staff billing page. Every query is pinned to the caller's own school (locationId from the session). */
export async function loadBillingOverview(locationId: string): Promise<BillingOverview> {
  const svc = createServiceClient();
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const [tz, people, aircraft, ledger, checkins] = await Promise.all([
    timezoneOf(locationId),
    allRows((a, b) => svc.from("people").select("*").eq("ghl_location_id", locationId).order("full_name").order("id").range(a, b)),
    svc.from("aircraft").select("*").eq("ghl_location_id", locationId).order("tail_number"),
    allRows((a, b) => svc.from("ledger_entries").select("student_id, amount_cents, created_at, checkin_id").eq("ghl_location_id", locationId).order("id").range(a, b)),
    allRows((a, b) => svc.from("checkins").select("id, reservation_id, created_at").eq("ghl_location_id", locationId).gte("created_at", since).order("created_at", { ascending: false }).order("id").range(a, b)),
  ]);
  if (people.error) throw new Error(`people read failed: ${people.error.message}`);
  if (aircraft.error) throw new Error(`aircraft read failed: ${aircraft.error.message}`);

  const peopleRows = (people.data ?? []) as Row[];
  const aircraftRows = (aircraft.data ?? []) as Row[];
  const aircraftOut: AircraftRateRow[] = aircraftRows.filter((a) => !a.retired_at).map((a) => ({
    id: String(a.id), tail: String(a.tail_number), hourlyRateCents: num(a.hourly_rate_cents),
    billingBasis: a.billing_basis === "tach" ? "tach" : "hobbs", fuelBilling: a.fuel_billing === "dry" ? "dry" : "wet",
    fuelPriceCentsPerGal: num(a.fuel_price_cents_per_gal),
  }));
  const instructors: InstructorRateRow[] = peopleRows.filter((p) => p.role === "cfi").map((p) => ({
    id: String(p.id), name: String(p.full_name), flightRateCents: num(p.flight_rate_cents), groundRateCents: num(p.ground_rate_cents),
  }));

  if (ledger.error) {
    // Table missing: the migration hasn't been run yet. Show rates-only setup state.
    return { ready: false, timezone: tz, students: [], totalOwedCents: 0, unbilled: [], aircraft: aircraftOut, instructors };
  }

  const ledgerRows = (ledger.data ?? []) as Row[];
  const bal = new Map<string, { cents: number; last: number }>();
  for (const e of ledgerRows) {
    const k = String(e.student_id);
    const cur = bal.get(k) ?? { cents: 0, last: 0 };
    cur.cents += Number(e.amount_cents);
    cur.last = Math.max(cur.last, Date.parse(String(e.created_at)));
    bal.set(k, cur);
  }
  const students: StudentBalance[] = peopleRows
    .filter((p) => p.role === "student" && (p.active || bal.has(String(p.id))))
    .map((p) => {
      const b = bal.get(String(p.id));
      return { id: String(p.id), name: String(p.full_name), active: !!p.active, balanceCents: b?.cents ?? 0, lastActivityMs: b ? b.last : null };
    })
    .sort((a, b) => b.balanceCents - a.balanceCents || a.name.localeCompare(b.name));

  // Check-ins that produced no charge at all (usually: no rate was set when the flight came back).
  const billed = new Set(ledgerRows.map((e) => e.checkin_id).filter(Boolean).map(String));
  const unbilledRows = ((checkins.data ?? []) as Row[]).filter((c) => !billed.has(String(c.id)));
  let unbilled: UnbilledFlight[] = [];
  if (unbilledRows.length) {
    const rs = await svc.from("reservations").select("id, student_id, aircraft_id, cfi_id, flight_type").eq("ghl_location_id", locationId).in("id", unbilledRows.map((c) => String(c.reservation_id)));
    const byId = new Map(((rs.data ?? []) as Row[]).map((r) => [String(r.id), r]));
    const nameOf = new Map(peopleRows.map((p) => [String(p.id), String(p.full_name)]));
    const tailOf = new Map(aircraftRows.map((a) => [String(a.id), String(a.tail_number)])); // removed airplanes too
    unbilled = unbilledRows.flatMap((c) => {
      const r = byId.get(String(c.reservation_id));
      if (!r) return [];
      const solo = r.flight_type === "solo";
      if (!r.aircraft_id && (!r.cfi_id || solo)) return []; // nothing billable
      const tail = r.aircraft_id ? tailOf.get(String(r.aircraft_id)) ?? null : null;
      return [{
        checkinId: String(c.id), reservationId: String(r.id), studentName: nameOf.get(String(r.student_id)) ?? "Unknown student",
        tail, checkedInAtMs: Date.parse(String(c.created_at)),
        reason: tail ? `No hourly rate was set for ${tail}` : "No instructor rate was set",
      }];
    });
  }

  return {
    ready: true, timezone: tz, students, unbilled, aircraft: aircraftOut, instructors,
    totalOwedCents: students.reduce((s, x) => s + Math.max(0, x.balanceCents), 0),
  };
}

export type StudentAccount = { ready: boolean; timezone: string; student: { id: string; name: string; email: string | null }; balanceCents: number; entries: LedgerEntry[]; autopay: AutopayInfo };

export async function loadStudentAccount(locationId: string, studentId: string): Promise<StudentAccount | null> {
  const svc = createServiceClient();
  const [tz, p, e, autopay] = await Promise.all([
    timezoneOf(locationId),
    svc.from("people").select("id, full_name, email, role").eq("ghl_location_id", locationId).eq("id", studentId).maybeSingle(),
    allRows((a, b) => svc.from("ledger_entries").select("*").eq("ghl_location_id", locationId).eq("student_id", studentId).order("created_at", { ascending: false }).order("id").range(a, b)),
    getAutopayInfo(locationId, studentId).catch((): AutopayInfo => ({ allowed: false, card: null, saved: null, failed: false })),
  ]);
  if (!p.data) return null;
  const entries = e.error ? [] : mapEntries((e.data ?? []) as Row[]);
  return {
    ready: !e.error, timezone: tz,
    student: { id: String(p.data.id), name: String(p.data.full_name), email: (p.data.email as string | null) ?? null },
    balanceCents: entries.reduce((s, x) => s + x.amountCents, 0),
    entries,
    autopay,
  };
}

/** Student portal: the signed-in student's own account (looked up by their session user id). */
export async function loadMyAccount(locationId: string, ghlUserId: string): Promise<StudentAccount | null> {
  const { data } = await createServiceClient().from("people").select("id").eq("ghl_location_id", locationId).eq("ghl_user_id", ghlUserId).eq("role", "student").maybeSingle();
  return data ? loadStudentAccount(locationId, String(data.id)) : null;
}

export type Receipt = {
  schoolName: string; timezone: string; reservationId: string; studentId: string; studentName: string;
  flightType: string; tail: string | null; cfiName: string | null; startMs: number; endMs: number;
  hobbs: { start: number; end: number } | null; tach: { start: number; end: number } | null;
  lines: LedgerEntry[]; totalCents: number;
};

export async function loadReceipt(locationId: string, reservationId: string): Promise<Receipt | null> {
  const svc = createServiceClient();
  const r = await svc.from("reservations").select("*").eq("ghl_location_id", locationId).eq("id", reservationId).maybeSingle();
  if (!r.data) return null;
  const res = r.data as Row;
  const ids = [res.student_id, res.cfi_id].filter(Boolean).map(String);
  const [loc, people, ac, ci, lines] = await Promise.all([
    svc.from("locations").select("name, timezone").eq("ghl_location_id", locationId).maybeSingle(),
    svc.from("people").select("id, full_name").eq("ghl_location_id", locationId).in("id", ids),
    res.aircraft_id ? svc.from("aircraft").select("tail_number").eq("ghl_location_id", locationId).eq("id", String(res.aircraft_id)).maybeSingle() : Promise.resolve({ data: null }),
    svc.from("checkins").select("hobbs_start, hobbs_end, tach_start, tach_end").eq("ghl_location_id", locationId).eq("reservation_id", reservationId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    svc.from("ledger_entries").select("*").eq("ghl_location_id", locationId).eq("reservation_id", reservationId).order("created_at"),
  ]);
  const nameOf = new Map(((people.data ?? []) as Row[]).map((p) => [String(p.id), String(p.full_name)]));
  const c = ci.data as Row | null;
  const entries = lines.error ? [] : mapEntries((lines.data ?? []) as Row[]);
  return {
    schoolName: String((loc.data as Row | null)?.name ?? "Flight school"),
    timezone: String((loc.data as Row | null)?.timezone ?? "America/Chicago"),
    reservationId, studentId: String(res.student_id), studentName: nameOf.get(String(res.student_id)) ?? "Student",
    flightType: String(res.flight_type), tail: ac.data ? String((ac.data as Row).tail_number) : null,
    cfiName: res.cfi_id ? nameOf.get(String(res.cfi_id)) ?? null : null,
    startMs: Date.parse(String(res.start_time)), endMs: Date.parse(String(res.end_time)),
    hobbs: c && c.hobbs_end != null ? { start: Number(c.hobbs_start), end: Number(c.hobbs_end) } : null,
    tach: c && c.tach_end != null ? { start: Number(c.tach_start), end: Number(c.tach_end) } : null,
    lines: entries,
    totalCents: entries.reduce((s, x) => s + x.amountCents, 0),
  };
}

/** Student id for a session user (to check receipt ownership). */
export async function studentIdForUser(locationId: string, ghlUserId: string): Promise<string | null> {
  const { data } = await createServiceClient().from("people").select("id").eq("ghl_location_id", locationId).eq("ghl_user_id", ghlUserId).maybeSingle();
  return data ? String(data.id) : null;
}
