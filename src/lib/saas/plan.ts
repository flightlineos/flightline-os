import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { isDemoTenant } from "@/lib/demo/tenant";
import { stripe, stripeConfigured } from "@/lib/payments/stripe";
import { recordEvent } from "@/lib/founder/events";
import { BASE_MAX_AIRCRAFT, PLANS, aircraftRoom, planKey, type PlanKey } from "./plans";
import { updateOrganizationSubscription } from "./store";

/** The Stripe price for a plan. Pro falls back to the older single-price variables. */
export function stripePriceFor(plan: PlanKey): string | null {
  const raw = plan === "starter"
    ? process.env.STRIPE_PRICE_BASE
    : process.env.STRIPE_PRICE_PRO || process.env.STRIPE_PRICE_FLAT || process.env.STRIPE_PRICE_STARTER;
  const id = raw?.trim();
  // Only a real Stripe price ID counts (an amount like "99" pasted by mistake would fail at checkout).
  return id && id.startsWith("price_") ? id : null;
}

export type SchoolPlan = {
  orgId: string;
  plan: PlanKey;
  aircraftCount: number;
  /** How many more airplanes fit on the current plan (Infinity on Pro). */
  room: number;
  stripeCustomerId: string | null;
  subscriptionStatus: string;
};

/** The school's plan and fleet size. Null for the built-in demo schools and anything without an organization row. */
export async function loadSchoolPlan(tenantKey: string): Promise<SchoolPlan | null> {
  if (isDemoTenant(tenantKey)) return null;
  const svc = createServiceClient();
  const { data: org } = await svc.from("organizations").select("id, plan_tier, stripe_customer_id, subscription_status").eq("tenant_key", tenantKey).maybeSingle();
  if (!org) return null;
  const { count } = await svc.from("aircraft").select("id", { count: "exact", head: true }).eq("ghl_location_id", tenantKey).is("retired_at", null);
  const plan = planKey(org.plan_tier as string | null);
  const aircraftCount = count ?? 0;
  return {
    orgId: String(org.id),
    plan,
    aircraftCount,
    room: aircraftRoom(plan, aircraftCount),
    stripeCustomerId: (org.stripe_customer_id as string | null) ?? null,
    subscriptionStatus: String(org.subscription_status ?? ""),
  };
}

export const planLimitMessage = (isAdmin: boolean) =>
  isAdmin
    ? `Flightline covers up to ${BASE_MAX_AIRCRAFT} airplanes. Adding more moves your school to ${PLANS.pro.name} at $${PLANS.pro.priceMonthly}/mo.`
    : `Your school's plan covers up to ${BASE_MAX_AIRCRAFT} airplanes. Ask an admin to move the school to ${PLANS.pro.name} to add more.`;

type StripeSub = { id: string; status: string; items: { data: { id: string; price: { id: string } }[] } };

/**
 * Moves the school to another plan. Updates the Stripe subscription's price first (prorated, so nothing is charged
 * during a trial), then the school's record. Schools without a Stripe subscription (or with Stripe off) just get
 * the record updated.
 */
export async function changeSchoolPlan(tenantKey: string, to: PlanKey): Promise<{ ok: true } | { ok: false; message: string }> {
  const school = await loadSchoolPlan(tenantKey);
  if (!school) return { ok: false, message: "We couldn't find your school's plan. Email support@flightlineos.com and we'll sort it out." };
  if (school.plan === to) return { ok: true };
  if (to === "starter" && school.aircraftCount > BASE_MAX_AIRCRAFT) {
    return { ok: false, message: `${PLANS.starter.name} covers up to ${BASE_MAX_AIRCRAFT} airplanes, and your fleet has ${school.aircraftCount}.` };
  }

  if (school.stripeCustomerId && stripeConfigured()) {
    const price = stripePriceFor(to);
    if (!price) {
      await recordEvent("error", "plan change", `No Stripe price configured for plan ${to}`);
      return { ok: false, message: "We couldn't change your plan just now. Email support@flightlineos.com and we'll do it for you." };
    }
    const list = await stripe<{ data: StripeSub[] }>("GET", "subscriptions", { customer: school.stripeCustomerId, status: "all", limit: 10 });
    const sub = list.ok ? list.data.data.find((s) => ["trialing", "active", "past_due"].includes(s.status)) : undefined;
    const item = sub?.items.data[0];
    if (!sub || !item) {
      await recordEvent("error", "plan change", list.ok ? `No live subscription for ${tenantKey}` : `Stripe list failed: ${list.message}`);
      return { ok: false, message: "We couldn't find your Flightline subscription. Email support@flightlineos.com and we'll sort it out." };
    }
    if (item.price.id !== price) {
      const upd = await stripe("POST", `subscriptions/${sub.id}`, {
        items: [{ id: item.id, price }],
        proration_behavior: "create_prorations",
        metadata: { planTier: to },
      });
      if (!upd.ok) {
        await recordEvent("error", "plan change", `Stripe update failed for ${tenantKey}: ${upd.message}`);
        return { ok: false, message: "We couldn't change your plan just now. Try again, or email support@flightlineos.com." };
      }
    }
  }

  await updateOrganizationSubscription(school.orgId, { planTier: to });
  await recordEvent("plan", tenantKey, `${school.plan} -> ${to}`);
  return { ok: true };
}
