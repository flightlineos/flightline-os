/** Shared by the landing page (client) and the trial/count logic (server). */
export const FOUNDING_LIMIT = 50;
export type FoundingOffer = { available: boolean; spotsLeft: number };

/**
 * Pricing shown everywhere (landing, trial page, sign-up form). Changing a price here changes the
 * copy only: the amount actually billed is the Stripe price (STRIPE_PRICE_FLAT) and the intro coupon
 * (STRIPE_INTRO_COUPON_ID, $50 off, repeating for INTRO_MONTHS). Keep them in step.
 */
export const PRICE_MONTHLY = 149;
export const INTRO_PRICE_MONTHLY = 99;
export const INTRO_MONTHS = 6;
