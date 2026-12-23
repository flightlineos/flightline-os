/**
 * The two plans, shown everywhere (landing, trial page, sign-up form, billing, admin MRR). Plans differ only by
 * fleet size: every feature is on both. Changing a price here changes the copy only: the amount actually billed
 * is the Stripe price (STRIPE_PRICE_BASE for Flightline, STRIPE_PRICE_PRO for Pro). Keep them in step.
 *
 * Stored in organizations.plan_tier: "starter" = Flightline, "pro" = Flightline Pro ("fleet" is legacy = Pro).
 */
export type PlanKey = "starter" | "pro";

export const BASE_MAX_AIRCRAFT = 4;
export const PRICE_BASE = 99;
export const PRICE_PRO = 249;
export const TRIAL_DAYS = 30;

export const PLANS: Record<PlanKey, { name: string; priceMonthly: number; maxAircraft: number | null }> = {
  starter: { name: "Flightline", priceMonthly: PRICE_BASE, maxAircraft: BASE_MAX_AIRCRAFT },
  pro: { name: "Flightline Pro", priceMonthly: PRICE_PRO, maxAircraft: null },
};

/** Any stored plan_tier to one of the two plans. Unknown or legacy tiers count as Pro (never blocks a school). */
export function planKey(tier: string | null | undefined): PlanKey {
  return tier === "starter" ? "starter" : "pro";
}

export function planFor(tier: string | null | undefined) {
  return PLANS[planKey(tier)];
}

/** The plan a fleet of this size needs. */
export function planForFleet(aircraftCount: number): PlanKey {
  return aircraftCount > BASE_MAX_AIRCRAFT ? "pro" : "starter";
}

/** How many more airplanes the plan allows (Infinity on Pro). */
export function aircraftRoom(tier: string | null | undefined, currentCount: number): number {
  const max = planFor(tier).maxAircraft;
  return max === null ? Infinity : Math.max(0, max - currentCount);
}
