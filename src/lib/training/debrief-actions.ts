"use server";

import { after } from "next/server";
import { z } from "zod";
import { fail, guard, invalid, STAFF, type ActionResult } from "@/lib/actions/common";
import { requireRole } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";
import { todayInTz } from "@/lib/dispatch/time";
import { sendDebriefToStudent } from "@/lib/email/debrief";
import { cleanCovered, hasContent } from "./debrief";
import { toDebrief } from "./debrief-load";
import { schoolTimezone } from "./load";

const text = (n: number) => z.string().trim().max(n).optional();
const SaveInput = z.object({
  reservationId: z.string().uuid(),
  covered: z.array(z.string().max(200)).max(60).default([]),
  wentWell: text(2000),
  workOn: text(2000),
  nextUp: text(1000),
});

type Row = Record<string, unknown>;

/** Save (or update) a flight's debrief. The first save sends it to the student. */
export async function saveDebrief(input: unknown): Promise<ActionResult<{ sent: boolean }>> {
  return guard<{ sent: boolean }>(async () => {
    const parsed = SaveInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const session = await requireRole(...STAFF);
    const loc = session.locationId;
    const svc = createServiceClient();

    const { data: res } = await svc.from("reservations").select("id, student_id, cfi_id, flight_type, status, start_time, aircraft_id")
      .eq("id", v.reservationId).eq("ghl_location_id", loc).maybeSingle();
    const r = res as Row | null;
    if (!r) return fail("RESERVATION_NOT_FOUND", "That flight wasn't found.");
    if (r.status !== "checked_in") return fail("NOT_CHECKED_IN", "Check the flight in first, then add lesson notes.");

    const covered = cleanCovered(v.covered);
    const content = { covered, wentWell: v.wentWell || null, workOn: v.workOn || null, nextUp: v.nextUp || null };
    if (!hasContent(content)) return fail("EMPTY", "Pick at least one thing you covered, or add a note.");

    const [tz, cfi, ac, existing] = await Promise.all([
      schoolTimezone(loc),
      r.cfi_id ? svc.from("people").select("full_name").eq("id", String(r.cfi_id)).eq("ghl_location_id", loc).maybeSingle() : Promise.resolve({ data: null }),
      r.aircraft_id ? svc.from("aircraft").select("tail_number").eq("id", String(r.aircraft_id)).eq("ghl_location_id", loc).maybeSingle() : Promise.resolve({ data: null }),
      svc.from("lesson_debriefs").select("id, notified_at").eq("reservation_id", v.reservationId).eq("ghl_location_id", loc).maybeSingle(),
    ]);
    const row = {
      ghl_location_id: loc,
      reservation_id: v.reservationId,
      student_id: String(r.student_id),
      cfi_id: r.cfi_id ? String(r.cfi_id) : null,
      cfi_name: (cfi.data as Row | null)?.full_name ? String((cfi.data as Row).full_name) : null,
      lesson_date: todayInTz(tz, Date.parse(String(r.start_time))),
      flight_type: String(r.flight_type),
      tail: (ac.data as Row | null)?.tail_number ? String((ac.data as Row).tail_number) : null,
      covered: content.covered,
      went_well: content.wentWell,
      work_on: content.workOn,
      next_up: content.nextUp,
      updated_at: new Date().toISOString(),
    };
    const prior = existing.data as Row | null;
    const firstSend = !prior?.notified_at;
    const write = prior
      ? svc.from("lesson_debriefs").update({ ...row, ...(firstSend ? { notified_at: new Date().toISOString() } : {}) }).eq("id", String(prior.id)).select("*").single()
      : svc.from("lesson_debriefs").insert({ ...row, created_by: session.userId, notified_at: new Date().toISOString() }).select("*").single();
    const { data: saved, error } = await write;
    if (error || !saved) {
      console.error("[training] save debrief failed", error?.message);
      return fail("DB_ERROR", "Something went wrong. Please try again.");
    }
    if (firstSend) {
      const d = toDebrief(saved as Row);
      try { after(() => sendDebriefToStudent(loc, d, row.cfi_id)); } catch (e) { console.error("[training] could not schedule debrief send", e); }
    }
    return { ok: true, sent: firstSend };
  });
}
