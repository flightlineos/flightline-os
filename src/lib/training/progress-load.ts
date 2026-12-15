import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { todayInTz } from "@/lib/dispatch/time";
import { schoolTimezone } from "./load";
import { computeTotals, NO_PRIOR, progress, type CertificateKey, type FlightEntry, type PriorTime, type Totals, type TrainingGoal } from "./progress";

type Row = Record<string, unknown>;
const n = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v) || 0);

export type FlightTimeRecord = {
  xc: number; night: number; instrument: number; nightLandings: number; toweredLandings: number; nightXc100: boolean; longSoloXc: boolean;
};

export function toFlightTime(r: Row): FlightTimeRecord {
  return {
    xc: n(r.xc_hours), night: n(r.night_hours), instrument: n(r.instrument_hours),
    nightLandings: n(r.night_landings), toweredLandings: n(r.towered_landings),
    nightXc100: !!r.night_xc_100nm, longSoloXc: !!r.long_solo_xc,
  };
}

function toPrior(r: Row | undefined): PriorTime {
  if (!r) return NO_PRIOR;
  return {
    total: n(r.total), dual: n(r.dual), solo: n(r.solo), xcDual: n(r.xc_dual), nightDual: n(r.night_dual), instrument: n(r.instrument),
    soloXc: n(r.solo_xc), nightLandings: n(r.night_landings), toweredLandings: n(r.towered_landings),
    nightXc100: !!r.night_xc_100nm, longSoloXc: !!r.long_solo_xc,
  };
}

/** Flight times already entered for these flights (reservation id → record). */
export async function loadFlightTimes(locationId: string, reservationIds: string[]): Promise<Record<string, FlightTimeRecord>> {
  const out: Record<string, FlightTimeRecord> = {};
  if (reservationIds.length === 0) return out;
  const { data, error } = await createServiceClient().from("flight_times").select("*").eq("ghl_location_id", locationId).in("reservation_id", reservationIds);
  if (error) throw new Error(`flight times read failed: ${error.message}`);
  for (const r of (data ?? []) as Row[]) out[String(r.reservation_id)] = toFlightTime(r);
  return out;
}

/** Every checked-in flight for these students, as logbook-style entries (oldest first). */
export async function loadFlightEntries(locationId: string, studentIds: string[], tz: string): Promise<Map<string, FlightEntry[]>> {
  const out = new Map<string, FlightEntry[]>(studentIds.map((id) => [id, []]));
  if (studentIds.length === 0) return out;
  const svc = createServiceClient();
  const rs = await svc.from("reservations").select("id, student_id, cfi_id, aircraft_id, departure_airport_id, flight_type, start_time")
    .eq("ghl_location_id", locationId).eq("status", "checked_in").in("student_id", studentIds).order("start_time").limit(5000);
  if (rs.error) throw new Error(`reservations read failed: ${rs.error.message}`);
  const rows = (rs.data ?? []) as Row[];
  if (rows.length === 0) return out;
  const ids = rows.map((r) => String(r.id));
  const chunks = <T,>(a: T[], size = 300) => Array.from({ length: Math.ceil(a.length / size) }, (_, i) => a.slice(i * size, i * size + size));
  const inChunks = async (table: string, cols: string, key: string) => {
    const parts = await Promise.all(chunks(ids).map((c) => svc.from(table).select(cols).eq("ghl_location_id", locationId).in(key, c)));
    for (const p of parts) if (p.error) throw new Error(`${table} read failed: ${p.error.message}`);
    return parts.flatMap((p) => (p.data ?? []) as unknown as Row[]);
  };
  const [checkins, notes, times, ac, ap, pe] = await Promise.all([
    inChunks("checkins", "reservation_id, hobbs_start, hobbs_end, cfi_minutes", "reservation_id"),
    inChunks("lesson_debriefs", "reservation_id, covered, work_on", "reservation_id").catch(() => [] as Row[]),
    inChunks("flight_times", "*", "reservation_id").catch(() => [] as Row[]),
    svc.from("aircraft").select("id, tail_number, make_model").eq("ghl_location_id", locationId),
    svc.from("airports").select("id, icao_airport_code").eq("ghl_location_id", locationId),
    svc.from("people").select("id, full_name").eq("ghl_location_id", locationId).eq("role", "cfi"),
  ]);
  const ciOf = new Map(checkins.map((c) => [String(c.reservation_id), c]));
  const noteOf = new Map(notes.map((d) => [String(d.reservation_id), d]));
  const timeOf = new Map(times.map((t) => [String(t.reservation_id), toFlightTime(t)]));
  const acOf = new Map(((ac.data ?? []) as Row[]).map((a) => [String(a.id), a]));
  const apOf = new Map(((ap.data ?? []) as Row[]).map((a) => [String(a.id), String(a.icao_airport_code)]));
  const cfiOf = new Map(((pe.data ?? []) as Row[]).map((p) => [String(p.id), String(p.full_name)]));

  for (const r of rows) {
    const id = String(r.id);
    const ci = ciOf.get(id);
    const hobbs = ci && ci.hobbs_end !== null && ci.hobbs_start !== null ? Math.round((n(ci.hobbs_end) - n(ci.hobbs_start)) * 10) / 10 : null;
    const a = r.aircraft_id ? acOf.get(String(r.aircraft_id)) : undefined;
    const note = noteOf.get(id);
    const t = timeOf.get(id);
    out.get(String(r.student_id))?.push({
      reservationId: id,
      date: todayInTz(tz, Date.parse(String(r.start_time))),
      flightType: r.flight_type as FlightEntry["flightType"],
      hobbs,
      instructorHours: Math.round((n(ci?.cfi_minutes) / 60) * 10) / 10,
      tail: a ? String(a.tail_number) : null,
      makeModel: a?.make_model ? String(a.make_model) : null,
      departure: r.departure_airport_id ? apOf.get(String(r.departure_airport_id)) ?? null : null,
      cfiName: r.cfi_id ? cfiOf.get(String(r.cfi_id)) ?? null : null,
      covered: Array.isArray(note?.covered) ? (note!.covered as unknown[]).map(String) : [],
      workOn: (note?.work_on as string | null) ?? null,
      xc: t?.xc ?? 0, night: t?.night ?? 0, instrument: t?.instrument ?? 0,
      nightLandings: t?.nightLandings ?? 0, toweredLandings: t?.toweredLandings ?? 0,
      nightXc100: t?.nightXc100 ?? false, longSoloXc: t?.longSoloXc ?? false,
    });
  }
  return out;
}

export async function loadPriorTimes(locationId: string, studentIds: string[]): Promise<Map<string, PriorTime>> {
  const out = new Map<string, PriorTime>();
  if (studentIds.length === 0) return out;
  const { data, error } = await createServiceClient().from("prior_flight_time").select("*").eq("ghl_location_id", locationId).in("student_id", studentIds);
  if (error) throw new Error(`prior time read failed: ${error.message}`);
  for (const r of (data ?? []) as Row[]) out.set(String(r.student_id), toPrior(r));
  return out;
}

export type StudentProgress = {
  today: string; prior: PriorTime; hasPrior: boolean; totals: Totals; progress: ReturnType<typeof progress>;
  /** "none": renter or already certificated, so no progress bars. */
  goal: TrainingGoal; certificates: CertificateKey[];
};

/** Training goal and certificates held, per student (defaults if the columns aren't there yet). */
async function loadProfiles(locationId: string, studentIds: string[]): Promise<Map<string, { goal: TrainingGoal; certificates: CertificateKey[] }>> {
  const out = new Map<string, { goal: TrainingGoal; certificates: CertificateKey[] }>();
  const { data, error } = await createServiceClient().from("people").select("id, training_goal, certificates_held").eq("ghl_location_id", locationId).in("id", studentIds);
  if (error) { console.error("[training] goal read failed", error.message); return out; }
  for (const r of (data ?? []) as Row[]) {
    out.set(String(r.id), { goal: r.training_goal === "none" ? "none" : "ppl_asel", certificates: Array.isArray(r.certificates_held) ? (r.certificates_held as CertificateKey[]) : [] });
  }
  return out;
}

/** Progress for several students (Training page). Students with no flights and no prior time are still included. */
export async function loadProgressFor(locationId: string, studentIds: string[]): Promise<Map<string, StudentProgress>> {
  const tz = await schoolTimezone(locationId);
  const today = todayInTz(tz);
  if (studentIds.length === 0) return new Map();
  const [entries, priors, profiles] = await Promise.all([loadFlightEntries(locationId, studentIds, tz), loadPriorTimes(locationId, studentIds), loadProfiles(locationId, studentIds)]);
  const out = new Map<string, StudentProgress>();
  for (const id of studentIds) {
    const prior = priors.get(id) ?? NO_PRIOR;
    const totals = computeTotals(entries.get(id) ?? [], prior, today);
    const prof = profiles.get(id) ?? { goal: "ppl_asel" as const, certificates: [] };
    out.set(id, { today, prior, hasPrior: priors.has(id), totals, progress: progress(totals), goal: prof.goal, certificates: prof.certificates });
  }
  return out;
}

/** The signed-in student's progress. Null when they aren't linked to a student profile. */
export async function loadMyProgress(locationId: string, ghlUserId: string): Promise<StudentProgress | null> {
  const me = await createServiceClient().from("people").select("id").eq("ghl_location_id", locationId).eq("ghl_user_id", ghlUserId).eq("role", "student").maybeSingle();
  if (me.error || !me.data) return null;
  const id = String((me.data as Row).id);
  return (await loadProgressFor(locationId, [id])).get(id) ?? null;
}
