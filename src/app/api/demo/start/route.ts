import { NextResponse, after, type NextRequest } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/service";
import { sendDemoLeadAlert } from "@/lib/email/account";
import { appOrigin, isSameOrigin } from "@/lib/auth/origin";
import { isLockedOut, recordFailure } from "@/lib/auth/rate-limit";
import { createDemoSchool, deleteExpiredDemos, recentDemoCount } from "@/lib/demo/sandbox";
import { isDevAuthEnabled } from "@/lib/env";
import { buildSessionCookies, signSession } from "@/lib/session";
import { SRC_COOKIE, decodeSource } from "@/lib/founder/source";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_PER_HOUR = 150; // all visitors together; a brake on scripted abuse

const Lead = z.object({
  firstName: z.string().trim().min(1).max(60),
  email: z.string().trim().toLowerCase().email().max(254),
});

/** "Open the demo" (form POST from /demo): builds a private demo school and signs the visitor in as its admin. */
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const raw = { firstName: String(form?.get("firstName") ?? ""), email: String(form?.get("email") ?? "") };
  const back = (error: string) => {
    const u = new URL("/demo", appOrigin(req));
    u.searchParams.set("error", error);
    if (raw.firstName) u.searchParams.set("first", raw.firstName.slice(0, 60));
    if (raw.email) u.searchParams.set("email", raw.email.slice(0, 254));
    return NextResponse.redirect(u, 303);
  };
  if (!isSameOrigin(req)) return back("blocked");
  if (String(form?.get("website") ?? "") !== "") return back("blocked"); // honeypot
  const lead = Lead.safeParse(raw);
  if (!lead.success) return back("details");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const key = `demo:${ip}`; // at most 8 demos per visitor per 15 minutes
  if ((await isLockedOut(key)) || (await recentDemoCount()) >= MAX_PER_HOUR) return back("busy");
  await recordFailure(key);
  try { after(() => deleteExpiredDemos(10)); } catch {}

  try {
    const demo = await createDemoSchool();
    const src = decodeSource(req.cookies.get(SRC_COOKIE)?.value);
    // Never block the demo on this: a failed save is logged, and the visitor still gets in.
    const { error: leadErr } = await createServiceClient().from("demo_leads").insert({ first_name: lead.data.firstName, email: lead.data.email, demo_tenant: demo.tenantKey, source: src?.source ?? null, campaign: src?.campaign ?? null });
    if (leadErr) console.error("[demo] lead not saved", leadErr.message);
    try { after(() => sendDemoLeadAlert(lead.data.firstName, lead.data.email).catch((e) => console.error("[demo] lead alert failed", e))); } catch {}
    const a = demo.members.admin;
    const token = await signSession({ userId: a.id, memberId: a.id, locationId: demo.tenantKey, appRole: "admin", email: a.email, name: a.name });
    const res = NextResponse.redirect(new URL("/dashboard", appOrigin(req)), 303);
    for (const c of buildSessionCookies(token, { devInsecure: isDevAuthEnabled() })) res.headers.append("Set-Cookie", c);
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    console.error("[demo] could not build", e);
    return back("failed");
  }
}
