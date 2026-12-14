import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { parseFaaAirport } from "./faa-airport";
import type { AirportLite } from "./types";

/**
 * Schools sign up with a home airport code, but the weather card reads the airports table, which
 * signup never filled. Creates the home airport (real runway + magnetic variation from the FAA) when
 * the school has no airports yet. Idempotent; returns null if it can't (it simply retries next time).
 */
export async function ensureHomeAirport(tenantKey: string, homeIcao: string | null | undefined): Promise<AirportLite | null> {
  const icao = (homeIcao ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{3,4}$/.test(icao)) return null;
  try {
    const svc = createServiceClient();
    const { data: existing } = await svc.from("airports").select("id").eq("ghl_location_id", tenantKey).limit(1);
    if (existing?.length) return null;
    const res = await fetch(`https://aviationweather.gov/api/data/airport?ids=${icao}&format=json`, { signal: AbortSignal.timeout(4000), headers: { "User-Agent": "FlightLine" } });
    if (!res.ok) return null;
    const faa = parseFaaAirport(await res.json(), icao);
    if (!faa) return null;
    const { data, error } = await svc.from("airports").insert({
      ghl_location_id: tenantKey, icao_airport_code: icao, name: faa.name,
      primary_runway_heading: faa.primaryRunwayHeading, magnetic_variation_deg: faa.magneticVariationDeg, is_home_base: true,
    }).select("id").single();
    if (error || !data) {
      // Another request created it at the same moment: fine.
      if (error && !/duplicate|unique/i.test(error.message)) console.error("[airports] home airport insert failed", error.message);
      return null;
    }
    return { id: String(data.id), icao, isHome: true, runwayHeadings: [faa.primaryRunwayHeading], magneticVariationDeg: faa.magneticVariationDeg };
  } catch (e) {
    console.error("[airports] home airport lookup failed", e);
    return null;
  }
}
