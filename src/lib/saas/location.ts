import "server-only";
import { ensureHomeAirport } from "@/lib/dispatch/home-airport";
import { ensureLocationRow, getOrganizationByTenantKey } from "@/lib/saas/store";

/**
 * Aircraft, people and reservations all hang off a `locations` row keyed by the school's tenant
 * key. Schools created by the trial signup before this existed didn't get one (idempotent).
 */
export async function ensureSchoolLocation(tenantKey: string): Promise<void> {
  await ensureLocationRow(tenantKey);
  const org = await getOrganizationByTenantKey(tenantKey).catch(() => null);
  await ensureHomeAirport(tenantKey, org?.homeIcao);
}
