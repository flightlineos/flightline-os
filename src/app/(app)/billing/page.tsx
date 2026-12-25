import { redirect } from "next/navigation";
import { requirePageSession } from "@/lib/session";
import { homeFor } from "@/lib/auth/landing";
import { loadBillingOverview } from "@/lib/billing/load";
import { getPaymentsStatus, syncAccount } from "@/lib/payments/connect";
import BillingBoard from "@/components/billing/BillingBoard";
import { getOrganizationByTenantKey } from "@/lib/saas/store";
import { loadSchoolPlan } from "@/lib/saas/plan";
import { schoolAllowsAutopay } from "@/lib/payments/autopay";

export const dynamic = "force-dynamic";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ stripe?: string }> }) {
  const session = await requirePageSession("/billing");
  if (session.appRole !== "admin" && session.appRole !== "dispatcher") redirect(homeFor(session.appRole));
  const { stripe } = await searchParams;
  let payments = await getPaymentsStatus(session.locationId);
  // Setup not finished (or just back from Stripe): read the account's current state from Stripe
  // directly, so the page is right even if the webhook hasn't arrived.
  if (payments.accountId && !payments.chargesEnabled) {
    await syncAccount(payments.accountId);
    payments = await getPaymentsStatus(session.locationId);
  }
  const [data, org, plan, allowAutopay] = await Promise.all([loadBillingOverview(session.locationId), getOrganizationByTenantKey(session.locationId), session.appRole === "admin" ? loadSchoolPlan(session.locationId) : null, schoolAllowsAutopay(session.locationId)]);
  const flash = stripe === "return" || stripe === "refresh" ? stripe : undefined;
  return <BillingBoard data={data} payments={payments} isAdmin={session.appRole === "admin"} flash={flash} replyTo={org?.contactEmail ?? ""} plan={plan ? { plan: plan.plan, aircraftCount: plan.aircraftCount } : null} allowAutopay={allowAutopay} />;
}
