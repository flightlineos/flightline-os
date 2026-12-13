import { NextResponse, type NextRequest } from "next/server";
import { isSameOrigin } from "@/lib/auth/origin";
import { isLockedOut, recordFailure } from "@/lib/auth/rate-limit";
import { pushConfigured, pushToProfiles } from "@/lib/push/send";
import { readSession } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** "Send a test": a notification to the signed-in person's own devices only. */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false }, { status: 403 });
  const session = await readSession();
  if (!session?.memberId) return NextResponse.json({ ok: false }, { status: 401 });
  if (!pushConfigured()) return NextResponse.json({ ok: false, message: "Notifications aren't set up on this server yet." }, { status: 503 });
  const key = `push-test:${session.memberId}`;
  if (await isLockedOut(key)) return NextResponse.json({ ok: false, message: "That's a lot of tests. Try again in a few minutes." }, { status: 429 });
  await recordFailure(key);
  const { data } = await createServiceClient().from("organization_members").select("profile_id").eq("id", session.memberId).maybeSingle();
  if (!data) return NextResponse.json({ ok: false }, { status: 401 });
  const sent = await pushToProfiles([String(data.profile_id)], { title: "Notifications are on", body: "You'll get bookings, changes, weather holds and reminders here.", url: "/account#notifications", tag: "test" });
  return NextResponse.json({ ok: sent > 0, sent, message: sent > 0 ? undefined : "We couldn't reach this device. Turn notifications off and on again." });
}
