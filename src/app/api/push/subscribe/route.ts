import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isSameOrigin } from "@/lib/auth/origin";
import { isDemoTenant } from "@/lib/demo/tenant";
import { isAllowedPushEndpoint } from "@/lib/push/endpoint";
import { readSession } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_DEVICES = 10;
const Sub = z.object({
  endpoint: z.string().refine(isAllowedPushEndpoint, "Unsupported push service"),
  keys: z.object({ p256dh: z.string().min(20).max(200).regex(/^[A-Za-z0-9_-]+=*$/), auth: z.string().min(10).max(100).regex(/^[A-Za-z0-9_-]+=*$/) }),
});

async function me(req: NextRequest) {
  if (!isSameOrigin(req)) return { error: NextResponse.json({ ok: false, message: "Request blocked" }, { status: 403 }) };
  const session = await readSession();
  if (!session?.memberId) return { error: NextResponse.json({ ok: false, message: "Please sign in again." }, { status: 401 }) };
  if (isDemoTenant(session.locationId)) return { error: NextResponse.json({ ok: false, message: "Notifications are turned off in the demo." }, { status: 403 }) };
  const { data } = await createServiceClient().from("organization_members").select("profile_id").eq("id", session.memberId).eq("status", "active").maybeSingle();
  if (!data) return { error: NextResponse.json({ ok: false, message: "Please sign in again." }, { status: 401 }) };
  return { profileId: String(data.profile_id) };
}

/** Turn notifications on for this device (a browser push subscription), for the signed-in account. */
export async function POST(req: NextRequest) {
  const who = await me(req);
  if ("error" in who) return who.error;
  const p = Sub.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ ok: false, message: "This browser's notifications aren't supported." }, { status: 400 });
  const svc = createServiceClient();
  // One device = one account: signing into another account on the same phone moves the device over.
  const { error } = await svc.from("push_subscriptions").upsert({
    profile_id: who.profileId, endpoint: p.data.endpoint, p256dh: p.data.keys.p256dh, auth: p.data.keys.auth,
    user_agent: (req.headers.get("user-agent") ?? "").slice(0, 300) || null,
  }, { onConflict: "endpoint" });
  if (error) {
    console.error("[push] subscribe failed", error.message);
    return NextResponse.json({ ok: false, message: "Couldn't turn notifications on. Please try again." }, { status: 500 });
  }
  // Keep the newest few devices per person.
  const { data: all } = await svc.from("push_subscriptions").select("id").eq("profile_id", who.profileId).order("created_at", { ascending: false });
  const extra = (all ?? []).slice(MAX_DEVICES).map((r) => String(r.id));
  if (extra.length) await svc.from("push_subscriptions").delete().in("id", extra);
  return NextResponse.json({ ok: true });
}

/** Turn notifications off for this device. */
export async function DELETE(req: NextRequest) {
  const who = await me(req);
  if ("error" in who) return who.error;
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string") return NextResponse.json({ ok: false }, { status: 400 });
  await createServiceClient().from("push_subscriptions").delete().eq("endpoint", body.endpoint).eq("profile_id", who.profileId);
  return NextResponse.json({ ok: true });
}
