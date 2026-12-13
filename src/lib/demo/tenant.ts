/**
 * Demo schools: a private, throwaway copy of a busy flight school for each prospect who clicks
 * "Try the live demo". Recognized by their tenant key, which only the demo builder creates
 * (real schools are "org_…"). Nothing in a demo may reach the outside world: no emails, no Stripe,
 * no webhooks, no file uploads. Demos are deleted after DEMO_TTL_HOURS.
 */
export const DEMO_PREFIX = "demo_";
export const DEMO_TTL_HOURS = 24;
export const DEMO_OFF = "That's turned off in the demo. Start a free trial to use it with your school.";

export function isDemoTenant(tenantKey: string | null | undefined): boolean {
  return typeof tenantKey === "string" && tenantKey.startsWith(DEMO_PREFIX);
}
