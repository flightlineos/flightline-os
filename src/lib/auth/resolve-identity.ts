import "server-only";
import { findMemberCredentials, getMemberById, getOrganizationById, type UserProfileRecord } from "@/lib/saas/store";
import { accessBlock, type AccessBlock } from "@/lib/saas/access";
import { createClientForClaims } from "@/lib/supabase/claims";
import { verifyPassword, normalizeUsername } from "@/lib/auth/password";
import type { AppRole } from "@/lib/session";

export type ResolvedIdentity = {
  userId: string;
  memberId: string;
  /** Tenant key (organizations.tenant_key); matches people/aircraft ghl_location_id rows. */
  locationId: string;
  organizationId: string;
  appRole: AppRole;
  email?: string;
  name?: string;
  mustChangePassword: boolean;
  /** Set when the school isn't active: they can sign in, but only reach /activate. */
  blocked: AccessBlock | null;
};

/**
 * Username + password sign-in against the SaaS store (src/lib/saas/store.ts).
 * Returns null for unknown users, wrong passwords and suspended members alike,
 * so callers can't reveal which one it was.
 */
export async function authenticate(rawUsername: unknown, password: unknown): Promise<ResolvedIdentity | null> {
  const username = normalizeUsername(rawUsername);
  const pw = typeof password === "string" ? password : "";
  const creds = username ? await findMemberCredentials(username) : null;
  // verifyPassword runs even when there's no account, keeping timing uniform.
  const ok = await verifyPassword(pw, creds?.passwordHash);
  if (!ok || !creds) return null;
  return toIdentity(creds.member);
}

/** Re-checks an existing session's member (used by middleware when renewing sessions). */
export async function resolveMember(memberId: string): Promise<ResolvedIdentity | null> {
  const member = await getMemberById(memberId);
  return member ? toIdentity(member) : null;
}

async function toIdentity(member: UserProfileRecord): Promise<ResolvedIdentity | null> {
  if (member.status !== "active") return null;
  const org = await getOrganizationById(member.organizationId);
  const locationId = org?.tenantKey ?? member.organizationId;
  const email = member.email || undefined;

  return {
    userId: email ? await linkedPersonId(locationId, email, member.id) : member.id,
    memberId: member.id,
    locationId,
    organizationId: member.organizationId,
    appRole: member.role,
    email,
    name: member.fullName || undefined,
    mustChangePassword: Boolean(member.mustChangePassword),
    blocked: org ? accessBlock({ tenantKey: org.tenantKey, status: org.subscriptionStatus, stripeCustomerId: org.stripeCustomerId }, !!process.env.STRIPE_SECRET_KEY) : null,
  };
}

/**
 * Dispatch data (flights, squawks) is keyed by people.ghl_user_id. Reuse an existing person's id
 * when one matches this email so returning users keep their history; otherwise use the member id.
 */
async function linkedPersonId(locationId: string, email: string, fallback: string): Promise<string> {
  try {
    const probe = await createClientForClaims({ userId: fallback, locationId, appRole: "resolver", email });
    const { data } = await probe
      .from("people")
      .select("ghl_user_id, active")
      .eq("ghl_location_id", locationId)
      .ilike("email", email.replace(/[\\%_]/g, "\\$&"))
      .limit(1)
      .maybeSingle();
    if (data?.active !== false && typeof data?.ghl_user_id === "string" && data.ghl_user_id) return data.ghl_user_id;
  } catch {}
  return fallback;
}
