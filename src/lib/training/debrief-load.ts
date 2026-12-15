import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import type { Debrief } from "./debrief";

type Row = Record<string, unknown>;

export function toDebrief(r: Row): Debrief {
  return {
    id: String(r.id),
    reservationId: String(r.reservation_id),
    studentId: String(r.student_id),
    cfiName: (r.cfi_name as string | null) ?? null,
    lessonDate: String(r.lesson_date),
    flightType: (r.flight_type as string | null) ?? null,
    tail: (r.tail as string | null) ?? null,
    covered: Array.isArray(r.covered) ? (r.covered as unknown[]).map(String) : [],
    wentWell: (r.went_well as string | null) ?? null,
    workOn: (r.work_on as string | null) ?? null,
    nextUp: (r.next_up as string | null) ?? null,
  };
}

/** Debriefs for these students, newest first (capped per call). */
export async function loadDebriefs(locationId: string, studentIds: string[], limit = 500): Promise<Debrief[]> {
  if (studentIds.length === 0) return [];
  const { data, error } = await createServiceClient()
    .from("lesson_debriefs")
    .select("*")
    .eq("ghl_location_id", locationId)
    .in("student_id", studentIds)
    .order("lesson_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`debriefs read failed: ${error.message}`);
  return ((data ?? []) as Row[]).map(toDebrief);
}

/**
 * For a dispatch day: each checked-in flight's own debrief, and for each booked flight the student's
 * most recent debrief from an earlier flight ("Last time"). Never throws.
 */
export async function debriefsForBoard(
  locationId: string,
  flights: { id: string; studentId: string; status: string; date: string }[],
): Promise<{ own: Record<string, Debrief>; last: Record<string, Debrief> }> {
  const own: Record<string, Debrief> = {};
  const last: Record<string, Debrief> = {};
  if (flights.length === 0) return { own, last };
  try {
    const students = [...new Set(flights.map((f) => f.studentId))];
    const all = await loadDebriefs(locationId, students, 50 * students.length);
    const byRes = new Map(all.map((d) => [d.reservationId, d]));
    for (const f of flights) {
      const mine = byRes.get(f.id);
      if (mine) own[f.id] = mine;
      if (f.status === "booked") {
        const prev = all.find((d) => d.studentId === f.studentId && d.reservationId !== f.id && d.lessonDate <= f.date);
        if (prev) last[f.id] = prev;
      }
    }
  } catch (e) {
    console.error("[training] debriefs for board failed", e);
  }
  return { own, last };
}

/** The signed-in student's most recent debriefs. */
export async function loadMyDebriefs(locationId: string, ghlUserId: string, limit = 5): Promise<Debrief[]> {
  const svc = createServiceClient();
  const me = await svc.from("people").select("id").eq("ghl_location_id", locationId).eq("ghl_user_id", ghlUserId).eq("role", "student").maybeSingle();
  if (me.error || !me.data) return [];
  return loadDebriefs(locationId, [String((me.data as Row).id)], limit);
}
