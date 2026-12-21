import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { buildSetupSteps, type SetupStep } from "./steps";

/** The admin's setup checklist for one school (all counts scoped to its tenant key). */
export async function loadSetupSteps(tenantKey: string): Promise<SetupStep[]> {
  const svc = createServiceClient();
  const count = { count: "exact" as const, head: true };
  const [aircraft, aircraftNoRate, cfiNoRate, students, instructors, org, reservations] = await Promise.all([
    svc.from("aircraft").select("id", count).eq("ghl_location_id", tenantKey).is("retired_at", null),
    svc.from("aircraft").select("id", count).eq("ghl_location_id", tenantKey).is("retired_at", null).eq("is_for_hire", true).is("hourly_rate_cents", null),
    svc.from("people").select("id", count).eq("ghl_location_id", tenantKey).eq("role", "cfi").eq("active", true).is("flight_rate_cents", null),
    svc.from("people").select("id", count).eq("ghl_location_id", tenantKey).eq("role", "student").eq("active", true),
    svc.from("people").select("id", count).eq("ghl_location_id", tenantKey).eq("role", "cfi").eq("active", true),
    svc.from("organizations").select("stripe_charges_enabled").eq("tenant_key", tenantKey).maybeSingle(),
    svc.from("reservations").select("id", count).eq("ghl_location_id", tenantKey),
  ]);
  return buildSetupSteps({
    aircraft: aircraft.count ?? 0,
    aircraftWithoutRate: aircraftNoRate.count ?? 0,
    instructorsWithoutRate: cfiNoRate.count ?? 0,
    students: students.count ?? 0,
    instructors: instructors.count ?? 0,
    paymentsEnabled: !!(org.data as { stripe_charges_enabled?: boolean } | null)?.stripe_charges_enabled,
    reservations: reservations.count ?? 0,
  });
}
