import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { evaluateReservations, type ReservationWeatherResult } from "./service";

/**
 * RESTRICTED system helper: re-evaluates the weather verdict of exactly ONE reservation using the
 * service-role client, because the database (rightly) stops students from writing weather_* columns.
 *
 * Why this is safe to call from a student's request:
 *  - locationId MUST come from the verified session, never from user input;
 *  - it touches one reservation id and writes only weather_flag / weather_detail (see service.ts);
 *  - every query inside evaluateReservations filters by ghl_location_id explicitly (RLS is bypassed here);
 *  - it never fires webhooks and never cancels anything.
 * Failures are logged and swallowed: a missing weather flag must never fail a booking.
 */
export async function evaluateReservationAsSystem(locationId: string, reservationId: string): Promise<ReservationWeatherResult[]> {
  try {
    return await evaluateReservations(createServiceClient(), locationId, { reservationIds: [reservationId] });
  } catch (e) {
    console.error("[weather] system evaluation failed", reservationId, e instanceof Error ? e.message : e);
    return [];
  }
}
