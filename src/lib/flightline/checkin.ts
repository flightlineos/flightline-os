import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

export type FlightCheckinInput = {
  reservationId: string;
  tailNumber: string;
  hobbsStart: number;
  hobbsEnd: number;
  tachStart: number;
  tachEnd: number;
  next100HourDueTach: number;
  squawkNotes?: string;
};

export type FlightCheckinRecord = {
  id: string;
  completedAt: string;
  reservationId: string;
  organizationId: string;
  tailNumber: string;
  hobbsDelta: number;
  tachDelta: number;
  tachEnd: number;
  hoursUntil100Hr: number;
  maintenanceAlert: "OK" | "DUE_SOON" | "OVERDUE";
  squawkNotes?: string;
};

const roundTenths = (n: number) => Math.round(n * 10) / 10;

export function maintenanceAlertFor(hoursUntil100Hr: number): FlightCheckinRecord["maintenanceAlert"] {
  if (hoursUntil100Hr <= 0) return "OVERDUE";
  if (hoursUntil100Hr <= 10) return "DUE_SOON";
  return "OK";
}

function mapRow(r: Record<string, unknown>): FlightCheckinRecord {
  return {
    id: String(r.id),
    completedAt: String(r.completed_at),
    reservationId: String(r.reservation_id),
    organizationId: String(r.ghl_location_id),
    tailNumber: String(r.tail_number),
    hobbsDelta: Number(r.hobbs_delta),
    tachDelta: Number(r.tach_delta),
    tachEnd: Number(r.tach_end),
    hoursUntil100Hr: Number(r.hours_until_100hr),
    maintenanceAlert: r.maintenance_alert as FlightCheckinRecord["maintenanceAlert"],
    squawkNotes: r.squawk_notes ? String(r.squawk_notes) : undefined,
  };
}

/**
 * Check-ins live in public.flight_checkins (RLS on, no policies: server-only). Every query is
 * filtered by the caller's own tenant key, which always comes from the session, never the client.
 */
export async function listFlightCheckins(locationId: string, limit = 50): Promise<FlightCheckinRecord[]> {
  const { data, error } = await createServiceClient()
    .from("flight_checkins")
    .select("*")
    .eq("ghl_location_id", locationId)
    .order("completed_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[checkins] list failed", error.message);
    return [];
  }
  return (data ?? []).map((r) => mapRow(r as Record<string, unknown>));
}

export async function recordFlightCheckin(
  locationId: string,
  input: FlightCheckinInput,
  completedBy: string
): Promise<FlightCheckinRecord> {
  const hoursUntil100Hr = roundTenths(input.next100HourDueTach - input.tachEnd);
  const { data, error } = await createServiceClient()
    .from("flight_checkins")
    .insert({
      ghl_location_id: locationId,
      reservation_id: input.reservationId,
      tail_number: input.tailNumber.trim().toUpperCase(),
      hobbs_delta: Math.max(0, roundTenths(input.hobbsEnd - input.hobbsStart)),
      tach_delta: Math.max(0, roundTenths(input.tachEnd - input.tachStart)),
      tach_end: input.tachEnd,
      hours_until_100hr: hoursUntil100Hr,
      maintenance_alert: maintenanceAlertFor(hoursUntil100Hr),
      squawk_notes: input.squawkNotes?.trim() || null,
      completed_by: completedBy,
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(`Failed to save check-in: ${error?.message ?? "unknown error"}`);
  return mapRow(data as Record<string, unknown>);
}
