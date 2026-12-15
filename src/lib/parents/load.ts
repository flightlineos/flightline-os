import "server-only";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/service";
import { loadStudentAccount, type StudentAccount } from "@/lib/billing/load";
import { getPaymentsStatus } from "@/lib/payments/connect";
import { loadDebriefs } from "@/lib/training/debrief-load";
import type { Debrief } from "@/lib/training/debrief";
import { loadProgressFor, type StudentProgress } from "@/lib/training/progress-load";
import { makeParentToken, readParentToken } from "./token";

type Row = Record<string, unknown>;

export type Guardian = { name: string | null; email: string | null; phone: string | null; isMinor: boolean; linkVersion: number; linkSentAt: string | null };

export function toGuardian(r: Row): Guardian {
  return {
    name: (r.guardian_name as string | null) ?? null, email: (r.guardian_email as string | null) ?? null, phone: (r.guardian_phone as string | null) ?? null,
    isMinor: !!r.is_minor, linkVersion: Number(r.guardian_link_version ?? 1), linkSentAt: (r.guardian_link_sent_at as string | null) ?? null,
  };
}

export const parentLinkFor = (personId: string, version: number) =>
  `${env().APP_URL.replace(/\/+$/, "")}/parent/${makeParentToken(personId, version, env().SESSION_SECRET)}`;

/** Guardian contact for these students (only those who have one). Never throws. */
export async function loadGuardians(locationId: string, studentIds: string[]): Promise<Map<string, Guardian>> {
  const out = new Map<string, Guardian>();
  if (studentIds.length === 0) return out;
  const { data, error } = await createServiceClient().from("people")
    .select("id, is_minor, guardian_name, guardian_email, guardian_phone, guardian_link_version, guardian_link_sent_at")
    .eq("ghl_location_id", locationId).in("id", studentIds);
  if (error) { console.error("[parents] read failed", error.message); return out; }
  for (const r of (data ?? []) as Row[]) out.set(String(r.id), toGuardian(r));
  return out;
}

export type UpcomingFlight = { id: string; startMs: number; endMs: number; flightType: string; tail: string | null; cfiName: string | null };

export type ParentView = {
  token: string;
  locationId: string;
  schoolName: string;
  schoolEmail: string | null;
  timezone: string;
  student: { id: string; name: string };
  guardianName: string | null;
  upcoming: UpcomingFlight[];
  lessons: Debrief[];
  progress: StudentProgress | null;
  account: StudentAccount | null;
  canPayOnline: boolean;
};

/** Everything the parent page shows, or null for a bad, revoked or unknown link. */
export async function loadParentView(token: string): Promise<ParentView | null> {
  const t = readParentToken(token, env().SESSION_SECRET);
  if (!t) return null;
  const svc = createServiceClient();
  const { data: p } = await svc.from("people")
    .select("id, ghl_location_id, full_name, role, active, guardian_name, guardian_email, guardian_link_version")
    .eq("id", t.personId).maybeSingle();
  const person = p as Row | null;
  if (!person || person.role !== "student" || !person.active || !person.guardian_email || Number(person.guardian_link_version) !== t.version) return null;
  const loc = String(person.ghl_location_id);
  const id = String(person.id);
  const [org, locRow, rs, lessons, progress, account, payments] = await Promise.all([
    svc.from("organizations").select("name, contact_email").eq("tenant_key", loc).maybeSingle(),
    svc.from("locations").select("timezone").eq("ghl_location_id", loc).maybeSingle(),
    svc.from("reservations").select("id, start_time, end_time, flight_type, aircraft_id, cfi_id").eq("ghl_location_id", loc).eq("student_id", id)
      .eq("status", "booked").gte("end_time", new Date().toISOString()).order("start_time").limit(5),
    loadDebriefs(loc, [id], 5).catch(() => [] as Debrief[]),
    loadProgressFor(loc, [id]).then((m) => m.get(id) ?? null).catch(() => null),
    loadStudentAccount(loc, id).catch(() => null),
    getPaymentsStatus(loc).catch(() => null),
  ]);
  const rows = (rs.data ?? []) as Row[];
  const acIds = [...new Set(rows.map((r) => r.aircraft_id).filter(Boolean).map(String))];
  const cfiIds = [...new Set(rows.map((r) => r.cfi_id).filter(Boolean).map(String))];
  const [ac, cf] = await Promise.all([
    acIds.length ? svc.from("aircraft").select("id, tail_number").eq("ghl_location_id", loc).in("id", acIds) : Promise.resolve({ data: [] }),
    cfiIds.length ? svc.from("people").select("id, full_name").eq("ghl_location_id", loc).in("id", cfiIds) : Promise.resolve({ data: [] }),
  ]);
  const tailOf = new Map(((ac.data ?? []) as Row[]).map((a) => [String(a.id), String(a.tail_number)]));
  const cfiOf = new Map(((cf.data ?? []) as Row[]).map((c) => [String(c.id), String(c.full_name)]));
  return {
    token, locationId: loc,
    schoolName: String((org.data as Row | null)?.name ?? "Your flight school"),
    schoolEmail: ((org.data as Row | null)?.contact_email as string | null) ?? null,
    timezone: String((locRow.data as Row | null)?.timezone ?? "America/Chicago"),
    student: { id, name: String(person.full_name) },
    guardianName: (person.guardian_name as string | null) ?? null,
    upcoming: rows.map((r) => ({
      id: String(r.id), startMs: Date.parse(String(r.start_time)), endMs: Date.parse(String(r.end_time)), flightType: String(r.flight_type),
      tail: r.aircraft_id ? tailOf.get(String(r.aircraft_id)) ?? null : null, cfiName: r.cfi_id ? cfiOf.get(String(r.cfi_id)) ?? null : null,
    })),
    lessons, progress, account,
    canPayOnline: !!payments?.chargesEnabled,
  };
}
