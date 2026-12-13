import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { groundedPush } from "./messages";
import { pushToManagers } from "./send";

/** A grounding squawk took an airplane out of service: tell the school's admins and dispatchers. */
export async function notifyGroundedAircraft(locationId: string, aircraftId: string, reason: string | null): Promise<void> {
  try {
    const { data: a } = await createServiceClient().from("aircraft").select("tail_number, grounded_reason").eq("id", aircraftId).eq("ghl_location_id", locationId).maybeSingle();
    if (!a) return;
    await pushToManagers(locationId, groundedPush({ tail: String(a.tail_number), reason: String(reason ?? a.grounded_reason ?? "Grounding squawk reported") }));
  } catch (e) {
    console.error("[push] grounded notice failed", e);
  }
}

/** Same, when the grounding squawk came in with a check-in. */
export async function notifyGrounded(locationId: string, reservationId: string, reason: string | null): Promise<void> {
  const { data: r } = await createServiceClient().from("reservations").select("aircraft_id").eq("id", reservationId).eq("ghl_location_id", locationId).maybeSingle();
  if (r?.aircraft_id) await notifyGroundedAircraft(locationId, String(r.aircraft_id), reason);
}
