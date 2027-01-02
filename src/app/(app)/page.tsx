import type { Metadata } from "next";
import HomeStructuredData from "@/components/HomeStructuredData";
import { Suspense } from "react";
import { ChevronRight, ExternalLink, Wallet } from "lucide-react";
import { redirect } from "next/navigation";
import { homeFor } from "@/lib/auth/landing";
import { readBlockedSession, readSession } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import type { AirportLite } from "@/lib/dispatch/types";
import { loadMyFlights } from "@/lib/student/load";
import WeatherSection from "@/components/dispatch/WeatherSection";
import { ensureHomeAirport } from "@/lib/dispatch/home-airport";
import { getOrganizationByTenantKey } from "@/lib/saas/store";
import WeatherBar, { WeatherBarSkeleton } from "@/components/dispatch/WeatherBar";
import MyFlightsClient from "@/components/student/MyFlightsClient";
import LandingPage from "@/components/LandingPage";
import MyAccountCard from "@/components/billing/MyAccountCard";
import { money } from "@/lib/billing/pricing";
import NotificationsSetup from "@/components/push/NotificationsSetup";
import { isDemoTenant } from "@/lib/demo/tenant";
import { loadMyAccount } from "@/lib/billing/load";
import { getPaymentsStatus } from "@/lib/payments/connect";
import { loadMyTraining } from "@/lib/training/load";
import MyEndorsementsCard from "@/components/training/MyEndorsementsCard";
import MyLessonsCard from "@/components/training/MyLessonsCard";
import { loadMyDebriefs } from "@/lib/training/debrief-load";
import { loadMyProgress } from "@/lib/training/progress-load";
import ProgressCard from "@/components/training/ProgressCard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function Home({ searchParams }: { searchParams: Promise<{ pay?: string }> }) {
  const session = await readSession();
  if (!session && (await readBlockedSession())) redirect("/activate");
  if (!session) return <><HomeStructuredData /><LandingPage /></>;
  if (session.userId === "dev-owner") redirect("/admin/clients");
  if (session.appRole !== "student") redirect(homeFor(session.appRole));

  const { supabase, locationId } = await createTenantSupabaseClient();
  const [{ data: rows }, flightsData, account, org, training, lessons, myProgress] = await Promise.all([
    supabase
      .from("airports")
      .select("id, icao_airport_code, name, primary_runway_heading, magnetic_variation_deg, is_home_base")
      .eq("ghl_location_id", locationId)
      .order("is_home_base", { ascending: false }),
    loadMyFlights(supabase, locationId, session.userId),
    loadMyAccount(locationId, session.userId).catch(() => null),
    getOrganizationByTenantKey(locationId).catch(() => null),
    loadMyTraining(locationId, session.userId).catch(() => null),
    loadMyDebriefs(locationId, session.userId).catch(() => []),
    loadMyProgress(locationId, session.userId).catch(() => null),
  ]);
  const payments = await getPaymentsStatus(locationId).catch(() => null);
  const { pay } = await searchParams;

  const airports: AirportLite[] = (rows ?? []).map((a) => {
    const variation = Number(a.magnetic_variation_deg ?? 0);
    const hdg = typeof a.primary_runway_heading === "number" ? a.primary_runway_heading : null;
    return {
      id: String(a.id),
      icao: String(a.icao_airport_code),
      name: (a.name as string | null) ?? null,
      runwayHeadings: hdg !== null ? [hdg] : [],
      magneticVariationDeg: Number.isFinite(variation) ? variation : 0,
      isHome: Boolean(a.is_home_base),
    };
  });
  if (airports.length === 0) {
    const home = await ensureHomeAirport(locationId, org?.homeIcao);
    if (home) airports.push(home);
  }

  return (
    <main className="mx-auto max-w-[110rem] space-y-4 p-3 md:p-4">
      {!isDemoTenant(session.locationId) && <NotificationsSetup variant="prompt" />}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Flight Briefing &amp; Reservations</h1>
          <p className="text-sm text-ink-3">Book and manage your flights, and check today&apos;s weather.</p>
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

      {account?.ready && account.balanceCents > 0 && (
        <a href="#account" className="flex min-h-[56px] items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/[0.07] px-4 py-2 hover:border-amber-400/60">
          <span className="flex items-center gap-2 text-sm font-semibold text-ink"><Wallet className="h-5 w-5 text-amber-300" aria-hidden /> Balance due <span className="font-mono text-lg font-bold tabular-nums text-amber-200">{money(account.balanceCents)}</span></span>
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-amber-200">{payments?.chargesEnabled ? "Pay" : "Details"} <ChevronRight className="h-4 w-4" aria-hidden /></span>
        </a>
      )}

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

      <MyLessonsCard lessons={lessons} />

      {myProgress && (myProgress.totals.flights > 0 || myProgress.hasPrior) && <ProgressCard id="progress" p={myProgress} csvHref="/api/training/flight-log" />}

      {training && <MyEndorsementsCard t={training} />}

      {account && <MyAccountCard account={account} canPayOnline={!!payments?.chargesEnabled} notice={pay === "canceled" ? "Payment canceled. Nothing was charged." : undefined} />}

      <section aria-label="Weather" className="space-y-2">
        <h2 className="text-base font-bold text-ink">Today&apos;s weather</h2>
        <WeatherSection schoolIcao={org?.homeIcao}>
          <Suspense fallback={<WeatherBarSkeleton />}>
            <WeatherBar airports={airports} />
          </Suspense>
        </WeatherSection>
      </section>
    </main>
  );
}
