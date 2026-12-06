import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SignJWT } from "jose";
import { env } from "@/lib/env";
import { requireSession, type Session } from "@/lib/session";

const JWT_TTL_SECONDS = 5 * 60;

export type TenantClaims = {
  userId: string;
  locationId: string;
  appRole: string; // admin | dispatcher | cfi | student | resolver (identity lookup only)
  email?: string;
};

/**
 * Short-lived JWT consumed by PostgREST. RLS policies read:
 *   auth.jwt() ->> 'ghl_location_id'   (tenant)
 *   auth.jwt() ->> 'app_role'          (role gates)
 *   auth.jwt() ->> 'sub'               (GHL userId; NOT a uuid, so never use auth.uid())
 */
export async function mintTenantJwt(c: TenantClaims): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    role: "authenticated",
    ghl_location_id: c.locationId,
    app_role: c.appRole,
    email: c.email,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(c.userId)
    .setAudience("authenticated")
    .setIssuedAt(now)
    .setExpirationTime(now + JWT_TTL_SECONDS)
    .sign(new TextEncoder().encode(env().SUPABASE_JWT_SECRET));
}

export async function createClientForClaims(c: TenantClaims): Promise<SupabaseClient> {
  const jwt = await mintTenantJwt(c);
  return createClient(env().SUPABASE_URL, env().SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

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
