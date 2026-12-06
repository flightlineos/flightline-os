import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { getStationWeather } from "@/lib/weather/cache";
import type { AirportLite } from "@/lib/dispatch/types";
import WeatherBarView from "./WeatherBarView";

/** Async server component: reads the 5-minute weather_cache (fetching from the FAA when stale). Streamed via Suspense. */
export default async function WeatherBar({
  airports,
  canSwitchHome = false,
}: {
  airports: AirportLite[];
  canSwitchHome?: boolean;
}) {
  const { supabase, locationId } = await createTenantSupabaseClient();
  const shown = [...airports]
    .sort((a, b) => Number(b.isHome) - Number(a.isHome) || a.icao.localeCompare(b.icao))
    .slice(0, 1);
  const wx = await getStationWeather(supabase, locationId, shown.map((a) => a.icao)); // never throws
  return (
    <WeatherBarView
      nowSec={Math.floor(Date.now() / 1000)}
      stations={shown.map((airport) => ({ airport, wx: wx.get(airport.icao) ?? null }))}
      allAirports={airports}
      canSwitchHome={canSwitchHome}
    />
  );
}

export function WeatherBarSkeleton() {
  return <div aria-busy="true" className="h-32 animate-pulse rounded-lg bg-panel-2" />;
}
