import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { getOrganizationByTenantKey } from "@/lib/saas/store";

/**
 * Aircraft, people and reservations all hang off a `locations` row keyed by the school's tenant
 * key. Schools created by the trial signup didn't get one, so make sure it exists (idempotent).
 */
export async function ensureSchoolLocation(tenantKey: string): Promise<void> {
  const svc = createServiceClient();
  const existing = await svc.from("locations").select("ghl_location_id").eq("ghl_location_id", tenantKey).maybeSingle();
  if (existing.error) throw new Error(`location read failed: ${existing.error.message}`);
  if (existing.data) return;
  const org = await getOrganizationByTenantKey(tenantKey);
  if (!org) throw new Error("school not found");
  const ins = await svc
    .from("locations")
    .upsert({ ghl_location_id: tenantKey, name: org.name, timezone: org.timezone || "America/Chicago" }, { onConflict: "ghl_location_id", ignoreDuplicates: true });
  if (ins.error) throw new Error(`location create failed: ${ins.error.message}`);
}
