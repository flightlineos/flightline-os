import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePageSession } from "@/lib/session";
import { homeFor } from "@/lib/auth/landing";
import { loadDashboard } from "@/lib/dashboard/load";
import DashboardBoard from "@/components/dashboard/DashboardBoard";
import SetupChecklist from "@/components/setup/SetupChecklist";
import SetupHelper from "@/components/setup/SetupHelper";
import { loadSetupSteps } from "@/lib/setup/checklist";
import { setupIssues } from "@/lib/setup/helper/knowledge";
import { helperEnabled, loadHelperSnapshot } from "@/lib/setup/helper/server";
import { isDemoTenant } from "@/lib/demo/tenant";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dashboard" };

/** The first page a school's admin sees. Money is on it, so nobody else gets in. */
export default async function DashboardPage() {
  const session = await requirePageSession("/dashboard");
  if (session.appRole !== "admin") redirect(homeFor(session.appRole));
  const locationId = session.locationId;
  const [data, setup] = await Promise.all([
    loadDashboard(locationId),
    isDemoTenant(locationId) ? null : loadSetupSteps(locationId).catch(() => null),
  ]);
  // The setup helper is there until the checklist is finished.
  const helper = setup && helperEnabled() && setup.some((s) => !s.done) ? await loadHelperSnapshot(locationId, setup).catch(() => null) : null;
  const nowMs = Date.now();
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: data.timezone, hour: "numeric", hourCycle: "h23" }).format(nowMs));
  return (
    <main className="mx-auto max-w-[110rem] space-y-4 p-3 md:p-4 xl:has-[[data-setup-helper=open]]:pr-[28rem]">
      {helper && <SetupHelper issues={setupIssues(helper)} schoolKey={locationId} />}
      <DashboardBoard data={data} firstName={(session.name ?? "").trim().split(/\s+/)[0] ?? ""} hour={hour} nowMs={nowMs} setup={setup && <SetupChecklist steps={setup} schoolKey={locationId} />} />
    </main>
  );
}
