import { redirect } from "next/navigation";
import { requirePageSession } from "@/lib/session";
import { homeFor } from "@/lib/auth/landing";
import { loadBillingOverview } from "@/lib/billing/load";
import BillingBoard from "@/components/billing/BillingBoard";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const session = await requirePageSession("/billing");
  if (session.appRole !== "admin" && session.appRole !== "dispatcher") redirect(homeFor(session.appRole));
  const data = await loadBillingOverview(session.locationId);
  return <BillingBoard data={data} />;
}
