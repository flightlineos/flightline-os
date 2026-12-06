"use server";

import { after } from "next/server";
import { env } from "@/lib/env";
import { requireRole, requireSession, type Session } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { fail, guard, invalid, isStaff, scheduleBookingNotification,
  scheduleDelivery, STAFF, type ActionResult } from "@/lib/actions/common";
import { validateWebhookUrl } from "@/lib/outbox/policy";
import { evaluateReservations } from "@/lib/weather/service";
import { evaluateReservationAsSystem } from "@/lib/weather/system";
import { mapDbError } from "./errors";
import { BookInput, CancelInput, CheckInInput, HoldInput, UpdateInput, WebhookUrlInput } from "./schemas";

export type { ActionResult, Fail } from "@/lib/actions/common";

/**
 * Weather verdict after a booking change. Staff: evaluated now, so the modal/grid already show the flag.
 * Students cannot write weather fields (DB guard), so their flag is computed after the response by a
 * restricted system helper (service role, one reservation, weather columns only). The dispatch grid
 * polls every minute, so staff see it almost immediately without a manual refresh.
 */
async function refreshWeather(session: Session, locationId: string, reservationId: string) {
  if (isStaff(session)) {
    try {
      const { supabase } = await createTenantSupabaseClient();
      await evaluateReservations(supabase, locationId, { reservationIds: [reservationId] });
    } catch (e) {
      console.error("[weather] post-write evaluation failed", e);
    }
    return;
  }
  try {
    after(async () => {
      await evaluateReservationAsSystem(locationId, reservationId); // never throws
    });
  } catch (e) {
    console.error("[weather] could not schedule evaluation", e);
  }
}


async function notifyReservation(
  supabase: Awaited<ReturnType<typeof createTenantSupabaseClient>>["supabase"],
  locationId: string,
  reservationId: string,
  event: "BOOKED" | "UPDATED" | "CANCELED"
) {
  try {
    const { data } = await supabase
      .from("reservations")
      .select("flight_type, start_time, end_time, aircraft_id")
      .eq("id", reservationId)
      .maybeSingle();
    const row = (data ?? {}) as {
      flight_type?: string | null;
      start_time?: string | null;
      end_time?: string | null;
      aircraft_id?: string | null;
    };
    const nowIso = new Date().toISOString();
    const endIso = row.end_time ?? new Date(Date.now() + 60 * 60 * 1000).toISOString();
    scheduleBookingNotification({
      locationId,
      event,
      reservationId,
      tailNumber: row.aircraft_id ?? "ASSIGNED",
      flightType: row.flight_type ?? "flight",
      startIso: row.start_time ?? nowIso,
      endIso,
    });
  } catch (e) {
    console.error("[notifications] reservation helper failed", e);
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
    await refreshWeather(session, locationId, reservationId);
    await notifyReservation(supabase, locationId, reservationId, "BOOKED");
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
    if (v.cfiId !== undefined) patch.cfi_id = v.cfiId;
    if (v.departureAirportId !== undefined) patch.departure_airport_id = v.departureAirportId;
    if (v.estimatedTachHours !== undefined) patch.estimated_tach_hours = v.estimatedTachHours;
    if (v.notes !== undefined) patch.notes = v.notes;
    // A weather hold was placed for the OLD time; rescheduling releases it (staff only: the DB blocks students).
    if ((v.startTime !== undefined || v.endTime !== undefined) && isStaff(session)) patch.weather_hold = false;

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

    await refreshWeather(session, locationId, v.reservationId);
    await notifyReservation(supabase, locationId, v.reservationId, "UPDATED");
    scheduleDelivery(locationId); // flight.updated is queued by the trigger when time/resources changed
    return { ok: true, reservationId: v.reservationId };
  });
}

export async function cancelFlight(input: unknown): Promise<ActionResult<{ reservationId: string }>> {
  return guard<{ reservationId: string }>(async () => {
    const parsed = CancelInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    await requireSession();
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

    await notifyReservation(supabase, locationId, parsed.data.reservationId, "CANCELED");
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
    await requireSession();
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
    return { ok: true, queued: (data as { queued: boolean }).queued };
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
    await requireRole("admin");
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
    await requireRole("admin", "dispatcher");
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
