"use server";

import { env } from "@/lib/env";
import { requireRole, requireSession, type Session } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { createServiceClient } from "@/lib/supabase/service";
import { after } from "next/server";
import { fail, guard, invalid, isStaff, scheduleDelivery, STAFF, type ActionResult } from "@/lib/actions/common";
import { notifyStaffOfStudentChange, notifyWeatherHold, sendBookingEmails, sendReceiptEmail, type BookingEvent } from "@/lib/email/flights";
import { notifyGrounded } from "@/lib/push/grounded";
import { chargeAfterCheckin } from "@/lib/payments/autopay";
import { validateWebhookUrl } from "@/lib/outbox/policy";
import { mapDbError } from "./errors";
import { DEMO_OFF, isDemoTenant } from "@/lib/demo/tenant";
import { BookInput, CancelInput, CheckInInput, HoldInput, UpdateInput, WebhookUrlInput } from "./schemas";
import { soloCheckFor } from "@/lib/training/load";
import { cfiBusyDuring } from "@/lib/calendar/sync";

export type { ActionResult, Fail } from "@/lib/actions/common";

/** Email the flight's student and instructor after the response is sent (never blocks or fails the action). */
function notifyReservation(reservationId: string, event: BookingEvent, byStudent = false) {
  try {
    after(() => sendBookingEmails(reservationId, event));
    if (byStudent && event !== "UPDATED") after(() => notifyStaffOfStudentChange(reservationId, event));
  } catch (e) {
    console.error("[email] could not schedule booking email", e);
  }
}

/** Blocks a solo flight when the student's solo endorsement or medical is known to be expired on that date. */
async function soloBlock(locationId: string, studentId: string, startIso: string): Promise<string | null> {
  try {
    return (await soloCheckFor(locationId, studentId, startIso)).block;
  } catch (e) {
    console.error("[flights] solo check failed; allowing the booking", e);
    return null;
  }
}

async function myPersonId(session: Session): Promise<string | null> {
  const { supabase, locationId } = await createTenantSupabaseClient();
  const { data } = await supabase
    .from("people")
    .select("id, active")
    .eq("ghl_location_id", locationId)
    .eq("ghl_user_id", session.userId)
    .maybeSingle();
  return data && (data as { active: boolean }).active ? (data as { id: string }).id : null;
}

// ---------------------------------------------------------------------------------------------
const REMOVED_MSG = "That airplane was removed from the fleet. Pick another one.";
/** Removed (retired) airplanes keep their history but can't be booked. */
async function aircraftRemoved(locationId: string, aircraftId: string): Promise<boolean> {
  const { data } = await createServiceClient().from("aircraft").select("retired_at").eq("id", aircraftId).eq("ghl_location_id", locationId).maybeSingle();
  return !!data?.retired_at;
}

export async function bookFlight(input: unknown): Promise<ActionResult<{ reservationId: string }>> {
  return guard<{ reservationId: string }>(async () => {
    const parsed = BookInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const session = await requireSession();
    const { supabase, locationId } = await createTenantSupabaseClient();

    let studentId = v.studentId;
    if (session.appRole === "student") {
      const me = await myPersonId(session);
      if (!me) return fail("NOT_PROVISIONED", "Your student profile isn't set up yet. Ask your school.");
      studentId = me; // students only ever book for themselves
    } else if (!isStaff(session)) {
      return fail("FORBIDDEN", "You don't have permission to do that.");
    } else if (!studentId) {
      return { ok: false, code: "INVALID_INPUT", message: "Choose a student.", fieldErrors: { studentId: ["Choose a student"] } };
    }

    if (v.aircraftId && (await aircraftRemoved(locationId, v.aircraftId))) return fail("AIRCRAFT_REMOVED", REMOVED_MSG);
    if (v.flightType === "solo") {
      const block = await soloBlock(locationId, studentId, v.startTime);
      if (block) return fail("SOLO_NOT_CURRENT", block);
    }
    // Students can't book an instructor over time their outside calendar shows as busy (staff still can).
    if (session.appRole === "student" && v.cfiId && (await cfiBusyDuring(locationId, v.cfiId, v.startTime, v.endTime))) {
      return fail("CFI_BUSY", "Your instructor isn't available for part of that time. Pick another time or instructor.");
    }

    const { data, error } = await supabase
      .from("reservations")
      .insert({
        ghl_location_id: locationId,
        flight_type: v.flightType,
        aircraft_id: v.aircraftId ?? null,
        cfi_id: v.cfiId ?? null,
        student_id: studentId,
        solo_supervision: v.soloSupervision,
        departure_airport_id: v.departureAirportId ?? null,
        start_time: v.startTime,
        end_time: v.endTime,
        estimated_tach_hours: v.estimatedTachHours ?? null,
        notes: v.notes ?? null,
        created_by: session.userId,
      })
      .select("id")
      .single();
    if (error || !data) {
      const m = mapDbError(error);
      if (m.code === "DB_ERROR") console.error("[flights] book failed", error?.message);
      return fail(m.code, m.message);
    }

    const reservationId = (data as { id: string }).id;
    notifyReservation(reservationId, "BOOKED", session.appRole === "student");
    scheduleDelivery(locationId); // flight.booked was queued by the database trigger
    return { ok: true, reservationId };
  });
}

export async function updateFlight(input: unknown): Promise<ActionResult<{ reservationId: string }>> {
  return guard<{ reservationId: string }>(async () => {
    const parsed = UpdateInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const session = await requireSession();
    const { supabase, locationId } = await createTenantSupabaseClient();

    const patch: Record<string, unknown> = {};
    if (v.startTime !== undefined) patch.start_time = v.startTime;
    if (v.endTime !== undefined) patch.end_time = v.endTime;
    if (v.aircraftId !== undefined) patch.aircraft_id = v.aircraftId;
    if (v.aircraftId && (await aircraftRemoved(locationId, v.aircraftId))) return fail("AIRCRAFT_REMOVED", REMOVED_MSG);
    if (v.cfiId !== undefined) patch.cfi_id = v.cfiId;
    if (v.departureAirportId !== undefined) patch.departure_airport_id = v.departureAirportId;
    if (v.estimatedTachHours !== undefined) patch.estimated_tach_hours = v.estimatedTachHours;
    if (v.notes !== undefined) patch.notes = v.notes;
    // A weather hold was placed for the OLD time; rescheduling releases it (staff only: the DB blocks students).
    if ((v.startTime !== undefined || v.endTime !== undefined) && isStaff(session)) patch.weather_hold = false;

    if (v.startTime !== undefined) {
      const cur = await supabase.from("reservations").select("flight_type, student_id").eq("id", v.reservationId).eq("ghl_location_id", locationId).maybeSingle();
      const r = cur.data as { flight_type: string; student_id: string } | null;
      if (r?.flight_type === "solo") {
        const block = await soloBlock(locationId, r.student_id, v.startTime);
        if (block) return fail("SOLO_NOT_CURRENT", block);
      }
    }
    if (session.appRole === "student" && (v.startTime !== undefined || v.endTime !== undefined || v.cfiId)) {
      const cur = await supabase.from("reservations").select("cfi_id, start_time, end_time").eq("id", v.reservationId).eq("ghl_location_id", locationId).maybeSingle();
      const r = cur.data as { cfi_id: string | null; start_time: string; end_time: string } | null;
      const cfi = v.cfiId !== undefined ? v.cfiId : r?.cfi_id;
      if (r && cfi && (await cfiBusyDuring(locationId, cfi, v.startTime ?? r.start_time, v.endTime ?? r.end_time))) {
        return fail("CFI_BUSY", "Your instructor isn't available for part of that time. Pick another time or instructor.");
      }
    }

    const { data, error } = await supabase
      .from("reservations")
      .update(patch)
      .eq("id", v.reservationId)
      .eq("ghl_location_id", locationId)
      .eq("status", "booked")
      .select("id")
      .maybeSingle();
    if (error) {
      const m = mapDbError(error);
      if (m.code === "DB_ERROR") console.error("[flights] update failed", error.message);
      return fail(m.code, m.message);
    }
    if (!data) return fail("RESERVATION_NOT_FOUND", "That reservation can't be changed (not found, or already completed or canceled).");

    notifyReservation(v.reservationId, "UPDATED");
    scheduleDelivery(locationId); // flight.updated is queued by the trigger when time/resources changed
    return { ok: true, reservationId: v.reservationId };
  });
}

export async function cancelFlight(input: unknown): Promise<ActionResult<{ reservationId: string }>> {
  return guard<{ reservationId: string }>(async () => {
    const parsed = CancelInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const session = await requireSession();
    const { supabase, locationId } = await createTenantSupabaseClient();

    const { data, error } = await supabase
      .from("reservations")
      .update({ status: "canceled", cancel_reason: parsed.data.reason ?? null, canceled_at: new Date().toISOString() })
      .eq("id", parsed.data.reservationId)
      .eq("ghl_location_id", locationId)
      .eq("status", "booked")
      .select("id")
      .maybeSingle();
    if (error) {
      const m = mapDbError(error);
      return fail(m.code, m.message);
    }
    if (!data) return fail("RESERVATION_NOT_FOUND", "That reservation can't be canceled (not found, or already completed or canceled).");

    notifyReservation(parsed.data.reservationId, "CANCELED", session.appRole === "student");
    scheduleDelivery(locationId); // flight.canceled queued by the trigger
    return { ok: true, reservationId: parsed.data.reservationId };
  });
}

// ---------------------------------------------------------------------------------------------
export type CheckInData = {
  checkinId: string;
  hobbsDelta: number | null;
  tachDelta: number | null;
  cfiMinutes: number;
  aircraftStatus: string | null;
  groundedReason: string | null;
  squawkIds: string[];
};

/** Staff: any flight. Students: their own solo flights only (enforced inside the SECURITY DEFINER function). */
export async function checkInFlight(input: unknown): Promise<ActionResult<CheckInData>> {
  return guard<CheckInData>(async () => {
    const parsed = CheckInInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const session = await requireSession();
    const { supabase, locationId } = await createTenantSupabaseClient();

    const { data, error } = await supabase.rpc("check_in_reservation", {
      p_reservation_id: v.reservationId,
      p_hobbs_end: v.hobbsEnd ?? null,
      p_tach_end: v.tachEnd ?? null,
      p_cfi_minutes: v.cfiMinutes ?? null,
      p_squawks: v.squawks,
    });
    if (error || !data) {
      const m = mapDbError(error);
      if (m.code === "DB_ERROR") console.error("[flights] check-in failed", error?.message);
      return fail(m.code, m.message);
    }

    const r = data as {
      checkin_id: string; hobbs_delta: number | null; tach_delta: number | null; cfi_minutes: number;
      aircraft_status: string | null; grounded_reason: string | null; squawk_ids: string[];
    };
    scheduleDelivery(locationId); // flight.checked_in (+ aircraft.grounded) queued atomically by the function
    if (r.aircraft_status === "grounded" && v.squawks.some((q) => q.severity === "grounding")) {
      try { after(() => notifyGrounded(locationId, v.reservationId, r.grounded_reason)); } catch (e) { console.error("[push] could not schedule grounded notice", e); }
    }
    // Staff check-ins email the receipt from finalizeCheckinBilling (after fuel/discount are added).
    if (session.appRole === "student") {
      try { after(async () => sendReceiptEmail(locationId, v.reservationId, await chargeAfterCheckin(locationId, v.reservationId))); } catch (e) { console.error("[email] could not schedule receipt", e); }
    }
    return {
      ok: true,
      checkinId: r.checkin_id,
      hobbsDelta: r.hobbs_delta,
      tachDelta: r.tach_delta,
      cfiMinutes: r.cfi_minutes,
      aircraftStatus: r.aircraft_status,
      groundedReason: r.grounded_reason,
      squawkIds: r.squawk_ids ?? [],
    };
  });
}

// ---------------------------------------------------------------------------------------------
/** "Trigger Weather Hold": the explicit human click that fires flight.weather_warning to GHL. */
export async function triggerWeatherHold(input: unknown): Promise<ActionResult<{ queued: boolean }>> {
  return guard<{ queued: boolean }>(async () => {
    const parsed = HoldInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    await requireRole(...STAFF);
    const { supabase, locationId } = await createTenantSupabaseClient();

    const { data, error } = await supabase.rpc("trigger_weather_hold", { p_reservation_id: parsed.data.reservationId });
    if (error || !data) {
      const m = mapDbError(error);
      return fail(m.code, m.message);
    }
    scheduleDelivery(locationId);
    const queued = (data as { queued: boolean }).queued;
    // Only when the hold is new, so pressing it twice doesn't notify twice.
    if (queued) { try { after(() => notifyWeatherHold(parsed.data.reservationId)); } catch (e) { console.error("[push] could not schedule hold notice", e); } }
    return { ok: true, queued };
  });
}

export async function releaseWeatherHold(input: unknown): Promise<ActionResult> {
  return guard<object>(async () => {
    const parsed = HoldInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    await requireRole(...STAFF);
    const { supabase } = await createTenantSupabaseClient();
    const { error } = await supabase.rpc("release_weather_hold", { p_reservation_id: parsed.data.reservationId });
    if (error) {
      const m = mapDbError(error);
      return fail(m.code, m.message);
    }
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------------------------
/** Admin: set (or clear) the GHL inbound-webhook URL events are delivered to. Allowlist-validated. */
export async function setWebhookUrl(input: unknown): Promise<ActionResult> {
  return guard<object>(async () => {
    const parsed = WebhookUrlInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    if (isDemoTenant((await requireRole("admin")).locationId)) return fail("DEMO", DEMO_OFF);
    const { supabase, locationId } = await createTenantSupabaseClient();

    let url: string | null = null;
    if (parsed.data.url) {
      const check = validateWebhookUrl(parsed.data.url, env().GHL_WEBHOOK_HOSTS.split(/\s+/).filter(Boolean));
      if (!check.ok) return { ok: false, code: "INVALID_WEBHOOK_URL", message: check.reason, fieldErrors: { url: [check.reason] } };
      url = check.url;
    }
    const { error } = await supabase.from("locations").update({ ghl_webhook_url: url }).eq("ghl_location_id", locationId);
    if (error) {
      const m = mapDbError(error);
      return fail(m.code, m.message);
    }
    return { ok: true };
  });
}

/** Staff: put FAILED events (e.g. after fixing the webhook URL) back in the queue. */
export async function retryFailedEvents(): Promise<ActionResult<{ requeued: number }>> {
  return guard<{ requeued: number }>(async () => {
    if (isDemoTenant((await requireRole("admin", "dispatcher")).locationId)) return fail("DEMO", DEMO_OFF);
    const { supabase, locationId } = await createTenantSupabaseClient();
    const { data, error } = await supabase
      .from("webhook_outbox")
      .update({ status: "pending", attempts: 0, next_attempt_at: new Date().toISOString(), last_error: null })
      .eq("ghl_location_id", locationId)
      .eq("status", "failed")
      .select("id");
    if (error) {
      const m = mapDbError(error);
      return fail(m.code, m.message);
    }
    scheduleDelivery(locationId);
    return { ok: true, requeued: (data ?? []).length };
  });
}
