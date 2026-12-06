import "server-only";
import type { GhlContext } from "@/lib/ghl/payload";
import { createClientForClaims } from "@/lib/supabase/tenant";
import { AppRoleSchema, type AppRole } from "@/lib/session";
import { AuthError } from "./errors";

/**
 * Maps a verified GHL user to an app role (people.role).
 *  - Existing active person  -> their role.
 *  - Unknown GHL *admin*     -> bootstrap: create the location row + an admin person (first-run onboarding).
 *  - Unknown non-admin       -> 403 NOT_PROVISIONED (an admin must add them first).
 */
export async function resolveIdentity(ghl: GhlContext): Promise<{ appRole: AppRole; name?: string }> {
  const probe = await createClientForClaims({
    userId: ghl.userId,
    locationId: ghl.locationId,
    appRole: "resolver",
    email: ghl.email,
  });

  const { data, error } = await probe
    .from("people")
    .select("role, full_name, active")
    .eq("ghl_location_id", ghl.locationId)
    .eq("ghl_user_id", ghl.userId)
    .maybeSingle();
  if (error) throw new AuthError("DB_ERROR", 500, error.message);

  if (data) {
    if (!data.active) throw new AuthError("NOT_PROVISIONED", 403, "Account disabled");
    return { appRole: AppRoleSchema.parse(data.role), name: data.full_name };
  }

  if (ghl.ghlRole !== "admin") throw new AuthError("NOT_PROVISIONED", 403);

  const admin = await createClientForClaims({
    userId: ghl.userId,
    locationId: ghl.locationId,
    appRole: "admin",
    email: ghl.email,
  });

  const loc = await admin
    .from("locations")
    .upsert({ ghl_location_id: ghl.locationId, name: ghl.locationId }, { onConflict: "ghl_location_id", ignoreDuplicates: true });
  if (loc.error) throw new AuthError("DB_ERROR", 500, loc.error.message);

  const person = await admin.from("people").upsert(
    {
      ghl_location_id: ghl.locationId,
      ghl_user_id: ghl.userId,
      role: "admin",
      full_name: ghl.name ?? ghl.email ?? "Admin",
      email: ghl.email ?? null,
    },
    { onConflict: "ghl_location_id,ghl_user_id", ignoreDuplicates: true },
  );
  if (person.error) throw new AuthError("DB_ERROR", 500, person.error.message);

  return { appRole: "admin", name: ghl.name };
}
