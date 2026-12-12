import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import type { UserProfileRecord } from "@/lib/saas/store";

export const PERSON_DOCS_BUCKET = "person-documents";
const VIEW_LINK_TTL_SECONDS = 10 * 60;

/** True for paths in our private bucket that belong to this tenant (not legacy full URLs). */
function isOwnPath(value: string | undefined, locationId: string): value is string {
  return !!value && !value.includes("://") && !value.startsWith("/") && value.startsWith(`${locationId}/`);
}

/**
 * Replaces stored document paths with short-lived signed view links. Paths from other tenants are
 * dropped rather than signed. Legacy values (full URLs saved before the bucket was private) pass through.
 */
export async function withSignedDocumentLinks(members: UserProfileRecord[], locationId: string): Promise<UserProfileRecord[]> {
  const paths = members.flatMap((m) => [m.medicalDocUrl, m.driverLicenseDocUrl]).filter((p) => isOwnPath(p, locationId));
  const signed = new Map<string, string>();
  if (paths.length > 0) {
    try {
      const { data } = await createServiceClient().storage.from(PERSON_DOCS_BUCKET).createSignedUrls(paths, VIEW_LINK_TTL_SECONDS);
      for (const d of data ?? []) if (d.path && d.signedUrl) signed.set(d.path, d.signedUrl);
    } catch (e) {
      console.error("[people/documents] signing failed", e);
    }
  }
  const resolve = (v: string | undefined) => {
    if (!v) return undefined;
    if (v.includes("://")) return v.startsWith("https://") ? v : undefined;
    return signed.get(v);
  };
  return members.map((m) => ({ ...m, medicalDocUrl: resolve(m.medicalDocUrl), driverLicenseDocUrl: resolve(m.driverLicenseDocUrl) }));
}
