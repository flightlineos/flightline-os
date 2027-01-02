import { NextResponse, type NextRequest } from "next/server";
import { appOrigin } from "@/lib/auth/origin";
import { recordEvent, errorText } from "@/lib/founder/events";
import { stripe } from "@/lib/payments/stripe";
import { liveStatus, type StripeSub } from "@/lib/saas/access";
import { applySubscription, loadBillingOrg } from "@/lib/saas/subscription";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Where Stripe sends a school after checkout. Opens the school from Stripe's own answer, without waiting for
 * the webhook. Saves only a subscription that is live now, so revisiting an old link changes nothing.
 */
export async function GET(req: NextRequest) {
  const go = (path: string) => {
    const res = NextResponse.redirect(new URL(path, appOrigin(req)), 303);
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  const id = req.nextUrl.searchParams.get("session_id") ?? "";
  if (!/^cs_[A-Za-z0-9_]{5,200}$/.test(id)) return go("/activate");
  try {
    const s = await stripe<{ status?: string; subscription?: StripeSub | string | null; metadata?: Record<string, string> | null }>("GET", `checkout/sessions/${id}`, { expand: ["subscription"] });
    if (!s.ok) throw new Error(s.message);
    const sub = s.data.subscription;
    const orgId = s.data.metadata?.organizationId;
    if (!orgId || !sub || typeof sub === "string" || sub.metadata?.organizationId !== orgId || !liveStatus(sub.status)) return go("/activate");
    const before = await loadBillingOrg({ id: orgId });
    if (!before) return go("/activate");
    if (before.block) await applySubscription(orgId, sub);
    return go(before.status === "canceled" ? "/dashboard" : `/trial?activated=1&school=${encodeURIComponent(before.name)}&icao=${encodeURIComponent(before.homeIcao)}`);
  } catch (e) {
    console.error("[billing/return]", e);
    await recordEvent("error", "checkout return", errorText(e));
    return go("/activate"); // checks again with Stripe, and the webhook is on its way too
  }
}
