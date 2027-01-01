/**
 * Whether a school may use Flightline, from its billing record. Pure, so it can be tested.
 * A blocked school's members can sign in, but only reach /activate (see session.ts).
 */
import { isDemoTenant } from "@/lib/demo/tenant";

export type AccessBlock = "unfinished" | "canceled";
export type LiveStatus = "trialing" | "active" | "past_due";
export type StripeSub = {
  id: string; status: string; customer: string; trial_end?: number | null; created?: number; cancel_at_period_end?: boolean;
  metadata?: Record<string, string | undefined> | null; items?: { data?: { price?: { id?: string } }[] };
};

/**
 * unfinished: signed up but never completed Stripe checkout (the first completed checkout saves the customer id).
 * Schools marked active by hand have no customer id and are never blocked, nor is anyone when Stripe is off.
 */
export function accessBlock(
  org: { tenantKey: string; status: string | null | undefined; stripeCustomerId: string | null | undefined },
  stripeOn: boolean,
): AccessBlock | null {
  if (isDemoTenant(org.tenantKey)) return null;
  if (org.status === "canceled") return "canceled";
  if (stripeOn && org.status === "trialing" && !org.stripeCustomerId) return "unfinished";
  return null;
}

/** Our status for a subscription that still counts, or null once it's over or never started (incomplete). */
export function liveStatus(stripeStatus: string | null | undefined): LiveStatus | null {
  switch (stripeStatus) {
    case "trialing": return "trialing";
    case "active": return "active";
    case "past_due":
    case "unpaid":
    case "paused": return "past_due";
    default: return null;
  }
}

/** This school's current subscription among everything Stripe lists: the newest one that's still live. */
export function pickLiveSubscription(subs: StripeSub[], orgId: string): StripeSub | null {
  return subs
    .filter((s) => s.metadata?.organizationId === orgId && liveStatus(s.status))
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))[0] ?? null;
}

const HOUR = 3_600_000;
export type TrialTerms = { kind: "full" } | { kind: "remaining"; endsAtMs: number } | { kind: "none" };

/**
 * The trial a checkout gets. New schools get the full trial. A returning school keeps whatever is left of
 * its original trial, and otherwise pays from today. (Stripe needs a trial end at least 48 hours away.)
 */
export function trialTerms(block: AccessBlock, trialEndsAt: string | null | undefined, nowMs: number): TrialTerms {
  if (block === "unfinished") return { kind: "full" };
  const ends = trialEndsAt ? Date.parse(trialEndsAt) : NaN;
  return ends > nowMs + 49 * HOUR ? { kind: "remaining", endsAtMs: ends } : { kind: "none" };
}
