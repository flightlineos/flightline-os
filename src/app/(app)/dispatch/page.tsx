import { Suspense } from "react";
import { requirePageSession } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { loadDispatchData } from "@/lib/dispatch/load";
import DayNav from "@/components/dispatch/DayNav";
import DispatchClient from "@/components/dispatch/DispatchClient";
import WeatherBar, { WeatherBarSkeleton } from "@/components/dispatch/WeatherBar";
import WeatherSection from "@/components/dispatch/WeatherSection";
import { ensureHomeAirport } from "@/lib/dispatch/home-airport";
import { getOrganizationByTenantKey } from "@/lib/saas/store";
import FeedbackCard from "@/components/feedback/FeedbackCard";
import SetupChecklist from "@/components/setup/SetupChecklist";
import NotificationsSetup from "@/components/push/NotificationsSetup";
import { loadSetupSteps } from "@/lib/setup/checklist";
import SetupHelper from "@/components/setup/SetupHelper";
import { setupIssues } from "@/lib/setup/helper/knowledge";
import { helperEnabled, loadHelperSnapshot } from "@/lib/setup/helper/server";
import { isDemoTenant } from "@/lib/demo/tenant";

export const dynamic = "force-dynamic";

export default async function DispatchPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const session = await requirePageSession("/dispatch");
  if (session.appRole === "student") {
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-xl font-semibold text-ink">Dispatch is for staff</h1>
        <p className="mt-2 text-ink-2">Ask your school to schedule or change flights for you.</p>
      </main>
    );
  }
  const { date } = await searchParams;
  const { supabase, locationId } = await createTenantSupabaseClient();
  const [data, setup, org, myPersonId] = await Promise.all([
    loadDispatchData(supabase, locationId, date, session.appRole),
    session.appRole === "admin" && !isDemoTenant(locationId) ? loadSetupSteps(locationId).catch(() => null) : null,
    getOrganizationByTenantKey(locationId).catch(() => null),
    session.appRole === "cfi"
      ? supabase.from("people").select("id").eq("ghl_location_id", locationId).eq("ghl_user_id", session.userId).eq("active", true).maybeSingle().then((r) => (r.data ? String(r.data.id) : null), () => null)
      : Promise.resolve(null),
  ]);
  // Schools that signed up before airports were set up automatically get their home airport now (once).
  if (data.airports.length === 0) {
    const home = await ensureHomeAirport(locationId, org?.homeIcao);
    if (home) data.airports = [home];
  }
  // The setup helper is there until the checklist is finished.
  const helper = setup && helperEnabled() && setup.some((s) => !s.done) ? await loadHelperSnapshot(locationId, setup).catch(() => null) : null;
  return (
    <main className="mx-auto max-w-[110rem] space-y-3 p-3 md:p-4 xl:has-[[data-setup-helper=open]]:pr-[28rem]">
      {setup && <SetupChecklist steps={setup} schoolKey={locationId} />}
      {helper && <SetupHelper issues={setupIssues(helper)} schoolKey={locationId} />}
      {!setup && !isDemoTenant(locationId) && <NotificationsSetup variant="prompt" />}
      <DayNav date={data.date} timezone={data.timezone} />
      <WeatherSection schoolIcao={org?.homeIcao} openOnDesktop>
        <Suspense fallback={<WeatherBarSkeleton />}>
          <WeatherBar airports={data.airports} canSwitchHome={session.appRole === "admin" || session.appRole === "dispatcher"} />
        </Suspense>
      </WeatherSection>
      <DispatchClient data={data} viewerPersonId={myPersonId} />
      {/* Students are turned away above, so only school staff ever see this. */}
      <FeedbackCard />
    </main>
  );
}
