import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

import { FOUNDING_LIMIT, type FoundingOffer } from "./founding-offer";

/** The founding-school price is real scarcity: it's offered only until FOUNDING_LIMIT schools have signed up. */
export { FOUNDING_LIMIT, type FoundingOffer };

export async function getFoundingOffer(): Promise<FoundingOffer> {
  try {
    const { count, error } = await createServiceClient()
      .from("organizations")
      .select("id", { count: "exact", head: true })
      .in("subscription_status", ["trialing", "active", "past_due"])
      .not("tenant_key", "like", "demo_%"); // demo schools aren't customers
    if (error) throw error;
    const left = Math.max(0, FOUNDING_LIMIT - (count ?? 0));
    return { available: left > 0, spotsLeft: left };
  } catch (e) {
    console.error("[founding] count failed", e);
    return { available: true, spotsLeft: FOUNDING_LIMIT };
  }
}
