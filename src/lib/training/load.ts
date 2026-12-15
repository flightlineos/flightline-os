import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { todayInTz } from "@/lib/dispatch/time";
import type { Debrief } from "./debrief";
import { loadDebriefs } from "./debrief-load";
import { loadProgressFor, type StudentProgress } from "./progress-load";
import { loadGuardians, type Guardian } from "@/lib/parents/load";
import { checkSolo, isDate, type EndorsementKind, type EndorsementRecord, type SoloCheck } from "./endorsements";

type Row = Record<string, unknown>;

function toRecord(r: Row): EndorsementRecord {
  return {
    id: String(r.id),
    studentId: String(r.student_id),
    kind: r.kind as EndorsementKind,
    label: (r.label as string | null) ?? null,
    aircraft: (r.aircraft as string | null) ?? null,
    issuedOn: String(r.issued_on),
    expiresOn: (r.expires_on as string | null) ?? null,
    cfiName: (r.cfi_name as string | null) ?? null,
    notes: (r.notes as string | null) ?? null,
    revoked: !!r.revoked_at,
  };
}

/** Endorsements for these students (all students when omitted), newest first. */
export async function loadEndorsements(locationId: string, studentIds?: string[]): Promise<EndorsementRecord[]> {
  if (studentIds && studentIds.length === 0) return [];
  let q = createServiceClient().from("endorsements").select("*").eq("ghl_location_id", locationId);
  if (studentIds) q = q.in("student_id", studentIds);
  const { data, error } = await q.order("issued_on", { ascending: false }).order("created_at", { ascending: false });
  if (error) throw new Error(`endorsements read failed: ${error.message}`);
  return ((data ?? []) as Row[]).map(toRecord);
}

/** people.id → medical expiry date (from the member's profile), for the given people. */
export async function loadMedicalDates(locationId: string, personIds: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  if (personIds.length === 0) return out;
  const svc = createServiceClient();
  const pe = await svc.from("people").select("id, ghl_user_id").eq("ghl_location_id", locationId).in("id", personIds);
  if (pe.error) throw new Error(`people read failed: ${pe.error.message}`);
  const memberOf = new Map<string, string>();
  for (const p of (pe.data ?? []) as Row[]) if (p.ghl_user_id) memberOf.set(String(p.id), String(p.ghl_user_id));
  const memberIds = [...new Set(memberOf.values())].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  const profileOf = new Map<string, string>();
  if (memberIds.length) {
    const om = await svc.from("organization_members").select("id, profile_id").in("id", memberIds);
    if (om.error) throw new Error(`members read failed: ${om.error.message}`);
    for (const m of (om.data ?? []) as Row[]) profileOf.set(String(m.id), String(m.profile_id));
  }
  const medicalOf = new Map<string, string | null>();
  const profileIds = [...new Set(profileOf.values())];
  if (profileIds.length) {
    const pr = await svc.from("profiles").select("id, medical_expires_at").in("id", profileIds);
    if (pr.error) throw new Error(`profiles read failed: ${pr.error.message}`);
    for (const p of (pr.data ?? []) as Row[]) medicalOf.set(String(p.id), isDate(p.medical_expires_at) ? String(p.medical_expires_at) : null);
  }
  for (const id of personIds) {
    const member = memberOf.get(id);
    const profile = member ? profileOf.get(member) : undefined;
    out.set(id, profile ? medicalOf.get(profile) ?? null : null);
  }
  return out;
}

export async function schoolTimezone(locationId: string): Promise<string> {
  const { data } = await createServiceClient().from("locations").select("timezone").eq("ghl_location_id", locationId).maybeSingle();
  return (data as Row | null)?.timezone ? String((data as Row).timezone) : "America/Chicago";
}

/** Solo check for one student and flight start (used when booking or moving a solo flight). */
export async function soloCheckFor(locationId: string, studentId: string, startIso: string): Promise<SoloCheck> {
  const svc = createServiceClient();
  const [tz, person, endorsements, medical] = await Promise.all([
    schoolTimezone(locationId),
    svc.from("people").select("full_name").eq("ghl_location_id", locationId).eq("id", studentId).maybeSingle(),
    loadEndorsements(locationId, [studentId]),
    loadMedicalDates(locationId, [studentId]),
  ]);
  const name = (person.data as Row | null)?.full_name ? String((person.data as Row).full_name) : "This student";
  return checkSolo({
    studentName: name, endorsements, medicalExpiresAt: medical.get(studentId) ?? null,
    date: todayInTz(tz, Date.parse(startIso)), today: todayInTz(tz),
  });
}

export type TrainingStudent = {
  id: string;
  name: string;
  medicalExpiresAt: string | null;
  endorsements: EndorsementRecord[];
  /** Solo status as of today. */
  check: SoloCheck;
  /** Most recent lesson notes (up to 5). */
  lessons: Debrief[];
  /** Hours toward the Private Pilot certificate; null if it couldn't be loaded. */
  progress: StudentProgress | null;
  /** Parent/guardian, if the school added one. */
  guardian: Guardian | null;
  /** Local date of their most recent checked-in flight or lesson, and of their next booking. */
  lastFlown: string | null;
  nextBooked: string | null;
  /** Days since lastFlown (null if never). */
  daysSinceFlown: number | null;
};


export type TrainingOverview = { today: string; students: TrainingStudent[]; cfis: { id: string; name: string }[] };

/** Active students with their endorsements and today's solo status, most urgent first. */
export async function loadTrainingOverview(locationId: string): Promise<TrainingOverview> {
  const svc = createServiceClient();
  const [tz, pe] = await Promise.all([
    schoolTimezone(locationId),
    svc.from("people").select("id, full_name, role, active").eq("ghl_location_id", locationId).eq("active", true).in("role", ["student", "cfi"]),
  ]);
  if (pe.error) throw new Error(`people read failed: ${pe.error.message}`);
  const people = (pe.data ?? []) as Row[];
  const studentRows = people.filter((p) => p.role === "student");
  const ids = studentRows.map((p) => String(p.id));
  const [endorsements, medical, debriefs] = await Promise.all([
    loadEndorsements(locationId, ids), loadMedicalDates(locationId, ids),
    loadDebriefs(locationId, ids, 2000).catch((e) => { console.error("[training] debriefs read failed", e); return [] as Debrief[]; }),
  ]);
  const nowIso = new Date().toISOString();
  const [progressOf, guardians, past, future] = await Promise.all([
    loadProgressFor(locationId, ids).catch((e) => { console.error("[training] progress read failed", e); return new Map<string, StudentProgress>(); }),
    loadGuardians(locationId, ids),
    ids.length ? svc.from("reservations").select("student_id, start_time").eq("ghl_location_id", locationId).eq("status", "checked_in").in("student_id", ids).order("start_time", { ascending: false }).limit(10000) : Promise.resolve({ data: [] }),
    ids.length ? svc.from("reservations").select("student_id, start_time").eq("ghl_location_id", locationId).eq("status", "booked").gte("start_time", nowIso).in("student_id", ids).order("start_time").limit(10000) : Promise.resolve({ data: [] }),
  ]);
  const lastOf = new Map<string, string>();
  for (const r of (past.data ?? []) as Row[]) if (!lastOf.has(String(r.student_id))) lastOf.set(String(r.student_id), todayInTz(tz, Date.parse(String(r.start_time))));
  const nextOf = new Map<string, string>();
  for (const r of (future.data ?? []) as Row[]) if (!nextOf.has(String(r.student_id))) nextOf.set(String(r.student_id), todayInTz(tz, Date.parse(String(r.start_time))));
  const today = todayInTz(tz);
  const rank = (s: TrainingStudent) => (s.check.block ? 0 : s.check.solo.state === "soon" || s.check.medical.state === "soon" ? 1 : s.endorsements.length ? 2 : 3);
  const students = studentRows.map((p): TrainingStudent => {
    const id = String(p.id);
    const mine = endorsements.filter((e) => e.studentId === id);
    const med = medical.get(id) ?? null;
    return { id, name: String(p.full_name), medicalExpiresAt: med, endorsements: mine, lessons: debriefs.filter((d) => d.studentId === id).slice(0, 5), progress: progressOf.get(id) ?? null,
      guardian: guardians.get(id) ?? null, lastFlown: lastOf.get(id) ?? null, nextBooked: nextOf.get(id) ?? null,
      daysSinceFlown: lastOf.has(id) ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lastOf.get(id)}T00:00:00Z`)) / 86_400_000) : null, check: checkSolo({ studentName: String(p.full_name), endorsements: mine, medicalExpiresAt: med, date: today, today }) };
  }).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const cfis = people.filter((p) => p.role === "cfi").map((p) => ({ id: String(p.id), name: String(p.full_name) })).sort((a, b) => a.name.localeCompare(b.name));
  return { today, students, cfis };
}

/** Solo warnings for the solo flights on a dispatch day: reservation id → check. Never throws. */
export async function soloChecksForFlights(locationId: string, timezone: string, flights: { id: string; studentId: string; studentName: string; startMs: number }[]): Promise<Record<string, SoloCheck>> {
  const out: Record<string, SoloCheck> = {};
  if (flights.length === 0) return out;
  try {
    const ids = [...new Set(flights.map((f) => f.studentId))];
    const [endorsements, medical] = await Promise.all([loadEndorsements(locationId, ids), loadMedicalDates(locationId, ids)]);
    const today = todayInTz(timezone);
    for (const f of flights) {
      out[f.id] = checkSolo({
        studentName: f.studentName, endorsements: endorsements.filter((e) => e.studentId === f.studentId),
        medicalExpiresAt: medical.get(f.studentId) ?? null, date: todayInTz(timezone, f.startMs), today,
      });
    }
  } catch (e) {
    console.error("[training] solo checks failed", e);
  }
  return out;
}

export type MyTraining = { today: string; check: SoloCheck; current: EndorsementRecord[] };

/** The signed-in student's own endorsements (current only) and today's solo status. Null if not linked. */
export async function loadMyTraining(locationId: string, ghlUserId: string): Promise<MyTraining | null> {
  const svc = createServiceClient();
  const me = await svc.from("people").select("id, full_name").eq("ghl_location_id", locationId).eq("ghl_user_id", ghlUserId).eq("role", "student").maybeSingle();
  if (me.error || !me.data) return null;
  const id = String((me.data as Row).id);
  const [tz, endorsements, medical] = await Promise.all([schoolTimezone(locationId), loadEndorsements(locationId, [id]), loadMedicalDates(locationId, [id])]);
  const today = todayInTz(tz);
  const check = checkSolo({ studentName: String((me.data as Row).full_name), endorsements, medicalExpiresAt: medical.get(id) ?? null, date: today, today });
  return { today, check, current: endorsements.filter((e) => !e.revoked && e.issuedOn <= today && (e.expiresOn === null || today <= e.expiresOn)) };
}
