import { NextResponse, after, type NextRequest } from "next/server";
import { appOrigin, isSameOrigin } from "@/lib/auth/origin";
import { isLockedOut, recordFailure } from "@/lib/auth/rate-limit";
import { createDemoSchool, deleteExpiredDemos, recentDemoCount } from "@/lib/demo/sandbox";
import { isDevAuthEnabled } from "@/lib/env";
import { buildSessionCookies, signSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_PER_HOUR = 150; // all visitors together; a brake on scripted abuse

/** "Open the demo" (form POST from /demo): builds a private demo school and signs the visitor in as its admin. */
export async function POST(req: NextRequest) {
  const back = (error: string) => NextResponse.redirect(new URL(`/demo?error=${error}`, appOrigin(req)), 303);
  if (!isSameOrigin(req)) return back("blocked");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const key = `demo:${ip}`; // at most 8 demos per visitor per 15 minutes
  if ((await isLockedOut(key)) || (await recentDemoCount()) >= MAX_PER_HOUR) return back("busy");
  await recordFailure(key);
  try { after(() => deleteExpiredDemos(10)); } catch {}

  try {
    const demo = await createDemoSchool();
    const a = demo.members.admin;
    const token = await signSession({ userId: a.id, memberId: a.id, locationId: demo.tenantKey, appRole: "admin", email: a.email, name: a.name });
    const res = NextResponse.redirect(new URL("/dispatch", appOrigin(req)), 303);
    for (const c of buildSessionCookies(token, { devInsecure: isDevAuthEnabled() })) res.headers.append("Set-Cookie", c);
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    console.error("[demo] could not build", e);
    return back("failed");
  }
}
