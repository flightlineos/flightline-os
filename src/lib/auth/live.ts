import "server-only";
import { accessBlock, type AccessBlock } from "@/lib/saas/access";
import type { AppRole } from "@/lib/session-token";
import { createServiceClient } from "@/lib/supabase/service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LiveCheck =
  | { status: "ok"; role: AppRole; name?: string }
  | { status: "blocked"; reason: AccessBlock; role: AppRole; name?: string } // valid sign-in, but the school isn't active
  | { status: "revoked" }
  | { status: "unknown" }; // couldn't check (transient error, dev/local account): keep the session

/**
 * Is this sign-in still good? No if the member was removed or suspended, or the password changed after the session was issued. Also returns the member's current role
 * so demotions apply on the next request instead of at the next daily renewal.
 */
export async function checkMemberSession(memberId: string, issuedAtSec: number): Promise<LiveCheck> {
  if (!UUID_RE.test(memberId)) return { status: "unknown" };
  try {
    // profiles(*) so the check keeps working before/after the sessions_valid_after column exists.
    const { data, error } = await createServiceClient()
      .from("organization_members")
      .select("status, role, profiles(*), organizations(tenant_key, subscription_status, stripe_customer_id)")
      .eq("id", memberId)
      .maybeSingle();
    if (error) {
      console.error("[auth] session check failed", error.message);
      return { status: "unknown" };
    }
    if (!data || data.status !== "active") return { status: "revoked" };
    const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v);
    const org = one(data.organizations as unknown as { tenant_key: string; subscription_status?: string; stripe_customer_id?: string | null } | null);
    const prof = one(data.profiles as { full_name?: string | null; sessions_valid_after?: string | null } | null);
    const validAfter = prof?.sessions_valid_after ? Math.floor(Date.parse(prof.sessions_valid_after) / 1000) : 0;
    if (issuedAtSec < validAfter) return { status: "revoked" };
    const reason = org ? accessBlock({ tenantKey: org.tenant_key, status: org.subscription_status, stripeCustomerId: org.stripe_customer_id }, !!process.env.STRIPE_SECRET_KEY) : null;
    if (reason) return { status: "blocked", reason, role: data.role as AppRole, name: prof?.full_name || undefined };
    return { status: "ok", role: data.role as AppRole, name: prof?.full_name || undefined };
  } catch (e) {
    console.error("[auth] session check failed", e);
    return { status: "unknown" };
  }
}

/** Signs a profile out everywhere: every session issued before now stops working. */
export async function revokeSessions(profileId: string): Promise<void> {
  const nowSec = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
  const { error } = await createServiceClient().from("profiles").update({ sessions_valid_after: nowSec }).eq("id", profileId);
  if (error) console.error("[auth] could not revoke sessions", error.message);
}
