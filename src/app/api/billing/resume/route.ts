import { NextResponse, type NextRequest } from "next/server";
import { appOrigin, isSameOrigin } from "@/lib/auth/origin";
import { errorText, recordEvent } from "@/lib/founder/events";
import { createCheckout, loadBillingOrg, syncIfPaid } from "@/lib/saas/subscription";
import { readBlockedSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The button on /activate: opens Stripe checkout for a school that is unfinished or canceled. */
export async function POST(req: NextRequest) {
  const go = (to: string) => {
    const res = NextResponse.redirect(new URL(to, appOrigin(req)), 303);
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  if (!isSameOrigin(req)) return new NextResponse(null, { status: 403 });
  const blocked = await readBlockedSession();
  if (!blocked || blocked.session.appRole !== "admin") return go("/activate");
  try {
    const org = await loadBillingOrg({ tenantKey: blocked.session.locationId });
    if (!org?.block) return go("/activate");
    // Never start a second subscription for a school that already has one.
    const now = await syncIfPaid(org, blocked.session.email);
    if (now === "open") return go("/dashboard");
    if (now === "unknown") return go("/activate?error=1");
    const c = await createCheckout(org, org.block, blocked.session.email);
    return go(c.ok ? c.url : "/activate?error=1");
  } catch (e) {
    console.error("[billing/resume]", e);
    await recordEvent("error", "restart checkout", errorText(e));
    return go("/activate?error=1");
  }
}
