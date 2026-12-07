import "server-only";
import { z } from "zod";
import { getOrganizationById, listTeamMembers } from "@/lib/saas/store";
import { createClientForClaims } from "@/lib/supabase/tenant";
import type { AppRole } from "@/lib/session";

export type ResolvedIdentity = {
  userId: string;
  /** Tenant key (organizations.tenant_key); matches people/aircraft ghl_location_id rows. */
  locationId: string;
  organizationId: string;
  appRole: AppRole;
  email: string;
  name?: string;
};

const Email = z.string().trim().toLowerCase().email().max(254);

export function normalizeEmail(raw: unknown): string | null {
  const r = Email.safeParse(raw);
  return r.success ? r.data : null;
}

/**
 * Maps an email address to an active organization member (src/lib/saas/store.ts).
 * Returns null for unknown, suspended, or malformed emails; callers must not reveal which.
 */
export async function resolveIdentity(rawEmail: string): Promise<ResolvedIdentity | null> {
  const email = normalizeEmail(rawEmail);
  if (!email) return null;

  const members = await listTeamMembers();
  const member = members.find((m) => m.status === "active" && m.email.trim().toLowerCase() === email);
  if (!member) return null;

  const org = await getOrganizationById(member.organizationId);
  if (org?.subscriptionStatus === "canceled") return null;
  const locationId = org?.tenantKey ?? member.organizationId;

  return {
    userId: await linkedPersonId(locationId, email, member.id),
    locationId,
    organizationId: member.organizationId,
    appRole: member.role,
    email,
    name: member.fullName || undefined,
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
