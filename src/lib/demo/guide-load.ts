import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { todayInTz } from "@/lib/dispatch/time";
import { isGuideStep, type GuideStep } from "./guide";

export type GuideState = { steps: GuideStep[]; checkin: { id: string; date: string } | null };

/** Demo guide: steps done so far, and the finished lesson still waiting for check-in (if any). Never throws. */
export async function loadGuide(locationId: string): Promise<GuideState> {
  try {
    const svc = createServiceClient();
    const [lead, loc, flight] = await Promise.all([
      svc.from("demo_leads").select("steps").eq("demo_tenant", locationId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      svc.from("locations").select("timezone").eq("ghl_location_id", locationId).maybeSingle(),
      svc.from("reservations").select("id, start_time").eq("ghl_location_id", locationId).eq("status", "booked").eq("flight_type", "dual")
        .not("aircraft_id", "is", null).lt("end_time", new Date().toISOString()).order("end_time", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const steps = ((lead.data?.steps as unknown[] | null) ?? []).filter(isGuideStep);
    const tz = String(loc.data?.timezone ?? "America/Chicago");
    // Once it's checked in, the same flight is where lesson notes go: the latest checked-in lesson without notes.
    let f = flight.data;
    if (!f) {
      const { data: recent } = await svc.from("reservations").select("id, start_time").eq("ghl_location_id", locationId).eq("status", "checked_in")
        .eq("flight_type", "dual").not("cfi_id", "is", null).lt("end_time", new Date().toISOString()).order("end_time", { ascending: false }).limit(5);
      const ids = (recent ?? []).map((r) => String(r.id));
      const { data: noted } = ids.length ? await svc.from("lesson_debriefs").select("reservation_id").in("reservation_id", ids) : { data: [] };
      const has = new Set((noted ?? []).map((n) => String(n.reservation_id)));
      f = (recent ?? []).find((r) => !has.has(String(r.id))) ?? null;
    }
    return { steps, checkin: f ? { id: String(f.id), date: todayInTz(tz, Date.parse(String(f.start_time))) } : null };
  } catch (e) {
    console.error("[demo] guide read failed", e);
    return { steps: [], checkin: null };
  }
}
