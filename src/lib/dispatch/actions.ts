"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { fail, guard, STAFF, type ActionResult } from "@/lib/actions/common";

export async function setHomeAirport(airportId: string): Promise<ActionResult<{ airportId: string }>> {
  const trimmedId = airportId.trim();
  if (!trimmedId) return fail("INVALID_INPUT", "Choose an airport first.");

  return guard(async () => {
    await requireRole(...STAFF);
    const { supabase, locationId } = await createTenantSupabaseClient();

    const { data: target, error: lookupError } = await supabase
      .from("airports")
      .select("id")
      .eq("id", trimmedId)
      .eq("ghl_location_id", locationId)
      .maybeSingle();

    if (lookupError) throw new Error(lookupError.message);
    if (!target) throw new Error("Airport not found for this location.");

    const { error: clearError } = await supabase
      .from("airports")
      .update({ is_home_base: false })
      .eq("ghl_location_id", locationId);

    if (clearError) throw new Error(clearError.message);

    const { error: setError } = await supabase
      .from("airports")
      .update({ is_home_base: true })
      .eq("id", trimmedId)
      .eq("ghl_location_id", locationId);

    if (setError) throw new Error(setError.message);

    revalidatePath("/dispatch");
    revalidatePath("/");

    return { ok: true, airportId: trimmedId };
  });
}

export async function setHomeAirportByIcao(
  icaoInput: string,
  runwayHeadingInput?: number,
): Promise<ActionResult<{ airportId: string; icao: string }>> {
  const icao = icaoInput.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,4}$/.test(icao)) {
    return fail("INVALID_INPUT", "Enter a valid 3- or 4-character airport code (e.g., KLSE or 5R4).");
  }

  const primaryRunway =
    typeof runwayHeadingInput === "number" && Number.isFinite(runwayHeadingInput) && runwayHeadingInput >= 0 && runwayHeadingInput <= 360
      ? Math.round(runwayHeadingInput)
      : 360;

  return guard(async () => {
    await requireRole(...STAFF);
    const { supabase, locationId } = await createTenantSupabaseClient();

    const { data: existing, error: findError } = await supabase
      .from("airports")
      .select("id")
      .eq("ghl_location_id", locationId)
      .eq("icao_airport_code", icao)
      .maybeSingle();

    if (findError) throw new Error(findError.message);

    let airportId = existing?.id as string | undefined;

    if (!airportId) {
      const { data: inserted, error: insertError } = await supabase
        .from("airports")
        .insert({
          ghl_location_id: locationId,
          icao_airport_code: icao,
          name: `${icao} Airport`,
          primary_runway_heading: primaryRunway,
          is_home_base: false,
        })
        .select("id")
        .single();

      if (insertError || !inserted) {
        throw new Error(insertError?.message ?? "Could not add airport.");
      }
      airportId = String(inserted.id);
    }

    const { error: clearError } = await supabase
      .from("airports")
      .update({ is_home_base: false })
      .eq("ghl_location_id", locationId);

    if (clearError) throw new Error(clearError.message);

    const { error: setError } = await supabase
      .from("airports")
      .update({ is_home_base: true })
      .eq("id", airportId)
      .eq("ghl_location_id", locationId);

    if (setError) throw new Error(setError.message);

    revalidatePath("/dispatch");
    revalidatePath("/");

    return { ok: true, airportId, icao };
  });
}
