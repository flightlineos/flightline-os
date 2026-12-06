import { requirePageSession } from "@/lib/session";
import { createOrganizationClient, listOrganizations, updateOrganizationSubscription, type PlanTier, type SubscriptionStatus } from "@/lib/saas/store";
import ClientsDashboard from "@/components/admin/ClientsDashboard";

export const dynamic = "force-dynamic";

export default async function AdminClientsPage() {
  const session = await requirePageSession("/admin/clients");
  if (session.userId !== "dev-owner") { const { redirect } = await import("next/navigation"); redirect(session.appRole === "student" ? "/my-flights" : "/dispatch"); }
  const orgs = await listOrganizations();

  async function createOrgAction(fd: FormData) {
    "use server";
    await requirePageSession("/admin/clients");
    await createOrganizationClient({
      name: String(fd.get("name") ?? ""), homeIcao: String(fd.get("homeIcao") ?? "KLSE"), timezone: "America/Chicago",
      planTier: (String(fd.get("planTier") ?? "pro") as PlanTier),
      subscriptionStatus: (String(fd.get("subscriptionStatus") ?? "trialing") as SubscriptionStatus),
      contactEmail: String(fd.get("contactEmail") ?? ""),
    });
  }
  async function updateOrgAction(id: string, patch: { planTier?: PlanTier; subscriptionStatus?: SubscriptionStatus }) {
    "use server";
    await requirePageSession("/admin/clients");
    await updateOrganizationSubscription(id, patch);
  }

  return (
    <main className="mx-auto max-w-[110rem] space-y-4 p-3 md:p-4">
      <div><h1 className="text-xl font-bold text-ink">Client Schools & Subscriptions</h1><p className="text-sm text-ink-3">Manage flight school tenants, monthly plans, and active dispatch workspaces.</p></div>
      <ClientsDashboard initialOrgs={orgs} activeLocationId={session.locationId} onCreateOrg={createOrgAction} onUpdateOrg={updateOrgAction} />
    </main>
  );
}
