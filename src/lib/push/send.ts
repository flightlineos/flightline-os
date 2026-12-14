import "server-only";
import webpush from "web-push";
import { isDemoTenant } from "@/lib/demo/tenant";
import { createServiceClient } from "@/lib/supabase/service";
import type { PushMessage } from "./messages";

let configured: boolean | null = null;
/** Push is optional: without the VAPID keys (local dev, or before setup) everything here is a no-op. */
export function pushConfigured(): boolean {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  configured = !!(pub && priv);
  if (configured) webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:support@flightlineos.com", pub!, priv!);
  return configured;
}

/**
 * Sends one notification to every device the given accounts turned notifications on for.
 * Never throws. Devices the push service says are gone (404/410) are forgotten.
 */
export async function pushToProfiles(profileIds: string[], msg: PushMessage): Promise<number> {
  const ids = [...new Set(profileIds.filter(Boolean))];
  if (!ids.length || !pushConfigured()) return 0;
  try {
    const svc = createServiceClient();
    const { data: subs } = await svc.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("profile_id", ids);
    if (!subs?.length) return 0;
    const payload = JSON.stringify(msg);
    const gone: string[] = [], ok: string[] = [];
    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: String(s.endpoint), keys: { p256dh: String(s.p256dh), auth: String(s.auth) } }, payload, { TTL: 12 * 3600, urgency: "high", timeout: 10_000 });
        ok.push(String(s.id));
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(String(s.id));
        else console.error("[push] send failed", code ?? e);
      }
    }));
    if (gone.length) await svc.from("push_subscriptions").delete().in("id", gone);
    if (ok.length) await svc.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).in("id", ok);
    return ok.length;
  } catch (e) {
    console.error("[push] failed", e);
    return 0;
  }
}

/** People (dispatch rows) → their accounts. people.ghl_user_id is the organization member id. */
async function profilesForPeople(locationId: string, personIds: string[]): Promise<string[]> {
  const svc = createServiceClient();
  const { data: people } = await svc.from("people").select("ghl_user_id").eq("ghl_location_id", locationId).in("id", personIds);
  const memberIds = (people ?? []).map((p) => p.ghl_user_id).filter(Boolean).map(String);
  if (!memberIds.length) return [];
  const { data: members } = await svc.from("organization_members").select("profile_id").in("id", memberIds).eq("status", "active");
  return (members ?? []).map((m) => String(m.profile_id));
}

export async function pushToPerson(locationId: string, personId: string | null | undefined, msg: PushMessage): Promise<number> {
  if (!personId || isDemoTenant(locationId) || !pushConfigured()) return 0;
  try {
    return await pushToProfiles(await profilesForPeople(locationId, [personId]), msg);
  } catch (e) {
    console.error("[push] person lookup failed", e);
    return 0;
  }
}

/** To a school's admins and dispatchers (e.g. an airplane was grounded). excludePersonIds: already told directly. */
export async function pushToManagers(locationId: string, msg: PushMessage, excludePersonIds: string[] = []): Promise<number> {
  if (isDemoTenant(locationId) || !pushConfigured()) return 0;
  try {
    const svc = createServiceClient();
    const { data: org } = await svc.from("organizations").select("id").eq("tenant_key", locationId).maybeSingle();
    if (!org) return 0;
    const { data: members } = await svc.from("organization_members").select("profile_id").eq("organization_id", org.id).eq("status", "active").in("role", ["admin", "dispatcher"]);
    const skip = new Set(excludePersonIds.length ? await profilesForPeople(locationId, excludePersonIds) : []);
    return await pushToProfiles((members ?? []).map((m) => String(m.profile_id)).filter((id) => !skip.has(id)), msg);
  } catch (e) {
    console.error("[push] managers lookup failed", e);
    return 0;
  }
}
