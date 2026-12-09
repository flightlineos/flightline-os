import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSession, type Session } from "@/lib/session";
import { createClientForClaims } from "./claims";

export { createClientForClaims, mintTenantJwt, type TenantClaims } from "./claims";

/**
 * Tenant-scoped client for the current request. Uses the anon key + a minted JWT,
 * NEVER the service-role key. RLS enforces isolation; callers should still add
 * .eq("ghl_location_id", locationId) and set ghl_location_id on inserts (defense in depth).
 */
export async function createTenantSupabaseClient(): Promise<{
  supabase: SupabaseClient;
  session: Session;
  locationId: string;
}> {
  const session = await requireSession();
  const supabase = await createClientForClaims({
    userId: session.userId,
    locationId: session.locationId,
    appRole: session.appRole,
    email: session.email,
  });
  return { supabase, session, locationId: session.locationId };
}
