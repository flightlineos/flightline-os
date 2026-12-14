import { Suspense } from "react";
import { ExternalLink } from "lucide-react";
import { redirect } from "next/navigation";
import { readSession } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import type { AirportLite } from "@/lib/dispatch/types";
import { loadMyFlights } from "@/lib/student/load";
import LocalWeatherMap from "@/components/dispatch/LocalWeatherMap";
import { getOrganizationByTenantKey } from "@/lib/saas/store";
import WeatherBar, { WeatherBarSkeleton } from "@/components/dispatch/WeatherBar";
import MyFlightsClient from "@/components/student/MyFlightsClient";
import LandingPage from "@/components/LandingPage";
import { getFoundingOffer } from "@/lib/saas/founding";
import MyAccountCard from "@/components/billing/MyAccountCard";
import NotificationsSetup from "@/components/push/NotificationsSetup";
import { isDemoTenant } from "@/lib/demo/tenant";
import { loadMyAccount } from "@/lib/billing/load";
import { getPaymentsStatus } from "@/lib/payments/connect";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ pay?: string }> }) {
  const session = await readSession(); if (!session) return <LandingPage founding={await getFoundingOffer()} />;
  if (session.userId === "dev-owner") redirect("/admin/clients");
  if (session.appRole !== "student") redirect("/dispatch");

  const { supabase, locationId } = await createTenantSupabaseClient();
  const [{ data: rows }, flightsData, account, org] = await Promise.all([
    supabase
      .from("airports")
      .select("id, icao_airport_code, name, primary_runway_heading, is_home_base")
      .eq("ghl_location_id", locationId)
      .order("is_home_base", { ascending: false }),
    loadMyFlights(supabase, locationId, session.userId),
    loadMyAccount(locationId, session.userId).catch(() => null),
    getOrganizationByTenantKey(locationId).catch(() => null),
  ]);
  const payments = await getPaymentsStatus(locationId).catch(() => null);
  const { pay } = await searchParams;

  const airports: AirportLite[] = (rows ?? []).map((a) => {
    const hdg = typeof a.primary_runway_heading === "number" ? a.primary_runway_heading : null;
    return {
      id: String(a.id),
      icao: String(a.icao_airport_code),
      name: (a.name as string | null) ?? null,
      runwayHeadings: hdg !== null ? [hdg] : [],
      magneticVariationDeg: 0,
      isHome: Boolean(a.is_home_base),
    };
  });

  return (
    <main className="mx-auto max-w-[110rem] space-y-4 p-3 md:p-4">
      {!isDemoTenant(session.locationId) && <NotificationsSetup variant="prompt" />}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Flight Briefing &amp; Reservations</h1>
          <p className="text-sm text-ink-3">Check live METAR/TAF conditions and book or manage your upcoming flights.</p>
        </div>
        <a
          href="https://aviationweather.gov"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-emerald-500 hover:text-emerald-400"
        >
          <span>AviationWeather.gov</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <LocalWeatherMap schoolIcao={org?.homeIcao} />
        </div>
        <div className="lg:col-span-7">
          <Suspense fallback={<WeatherBarSkeleton />}>
            <WeatherBar airports={airports} />
          </Suspense>
        </div>
      </div>

      {account && <MyAccountCard account={account} canPayOnline={!!payments?.chargesEnabled} notice={pay === "canceled" ? "Payment canceled. Nothing was charged." : undefined} />}

      {flightsData ? (
        <div className="[&>main]:max-w-none [&>main]:p-0">
          <MyFlightsClient data={flightsData} />
        </div>
      ) : (
        <section className="rounded-xl border border-line bg-panel p-4">
          <h2 className="text-base font-semibold text-ink">Student profile not linked</h2>
          <p className="mt-1 text-sm text-ink-3">Ask your flight school to add your student profile so you can book and manage flights here.</p>
        </section>
      )}
    </main>
  );
}
