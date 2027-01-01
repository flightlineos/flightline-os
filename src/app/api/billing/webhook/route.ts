import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { updateOrganizationSubscription, type PlanTier, type SubscriptionStatus } from "@/lib/saas/store";
import { createServiceClient } from "@/lib/supabase/service";
import { recordEvent } from "@/lib/founder/events";
import { liveStatus } from "@/lib/saas/access";
import { applySubscription, loadBillingOrg, lookUpSubscription, tierForPrice } from "@/lib/saas/subscription";

const VALID_TIERS: PlanTier[] = ["starter", "pro", "fleet"];

function verifyStripeSignature(rawBody: string, signatureHeader: string | null, secret: string): boolean {
  if (!signatureHeader) return false;

  const parts = signatureHeader.split(",").map((p) => p.trim());
  const timestampPart = parts.find((p) => p.startsWith("t="));
  const v1Signatures = parts
    .filter((p) => p.startsWith("v1="))
    .map((p) => p.slice(3))
    .filter(Boolean);

  if (!timestampPart || v1Signatures.length === 0) return false;
  const timestamp = timestampPart.slice(2);
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > 300) return false;

  const signedPayload = `${timestamp}.${rawBody}`;
  const expected = crypto.createHmac("sha256", secret).update(signedPayload, "utf8").digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");

  return v1Signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, "utf8");
    return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
  });
}

function parsePlanTier(raw: unknown): PlanTier | undefined {
  if (typeof raw !== "string") return undefined;
  if (raw === "flat") return "pro"; // the old single $249 plan
  return (VALID_TIERS as string[]).includes(raw) ? (raw as PlanTier) : undefined;
}

function mapStripeSubStatus(raw: unknown): SubscriptionStatus | undefined {
  switch (raw) {
    case "canceled":
    case "incomplete_expired":
      return "canceled";
    default:
      return liveStatus(raw as string) ?? undefined; // incomplete: not started yet, so nothing to save
  }
}

export async function POST(req: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return NextResponse.json({ ok: false, error: "STRIPE_WEBHOOK_SECRET is not configured" }, { status: 500 });
  }

  const rawBody = await req.text();
  const sigHeader = req.headers.get("stripe-signature");

  if (!verifyStripeSignature(rawBody, sigHeader, webhookSecret)) {
    return NextResponse.json({ ok: false, error: "Invalid Stripe signature" }, { status: 401 });
  }
  // HQ shows when Stripe last reached us (a signed delivery proves the webhook and its secret work).
  await recordEvent("stripe", "subscriptions", (() => { try { return String(JSON.parse(rawBody)?.type ?? "event"); } catch { return "event"; } })());

  let event: {
    type?: string;
    data?: {
      object?: {
        id?: string;
        status?: string;
        payment_status?: string;
        amount_paid?: number;
        trial_end?: number | null;
        canceled_at?: number | null;
        cancel_at_period_end?: boolean;
        cancellation_details?: { comment?: string | null; feedback?: string | null; reason?: string | null } | null;
        customer?: string;
        metadata?: Record<string, string | undefined>;
        items?: { data?: { price?: { id?: string } }[] };
        subscription_details?: { metadata?: Record<string, string | undefined> };
        parent?: { subscription_details?: { metadata?: Record<string, string | undefined> } | null } | null;
      };
    };
  };

  try {
    event = JSON.parse(rawBody) as typeof event;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  const obj = event.data?.object;
  // Subscriptions and checkout sessions carry our metadata directly. Invoices have their own (usually empty)
  // metadata, with the subscription's under subscription_details (older API versions) or
  // parent.subscription_details (2025-03-31 and later), so use the first one that names the school.
  const metadata = [obj?.metadata, obj?.parent?.subscription_details?.metadata, obj?.subscription_details?.metadata]
    .find((m) => m && typeof m.organizationId === "string") ?? obj?.metadata ?? {};
  const organizationId = metadata.organizationId;
  // The subscription's own price wins over metadata, so the plan stays right however the price was changed.
  const priceId = obj?.items?.data?.[0]?.price?.id;
  const planTier = (priceId ? tierForPrice(priceId) : undefined) ?? parsePlanTier(metadata.planTier);

  if (!organizationId) {
    return NextResponse.json({ ok: true, ignored: true, reason: "Missing organizationId metadata" });
  }

  let nextStatus: SubscriptionStatus | undefined;
  switch (event.type) {
    case "checkout.session.completed":
      nextStatus = obj?.payment_status === "no_payment_required" ? "trialing" : "active";
      break;
    case "customer.subscription.created":
    case "customer.subscription.updated":
      nextStatus = mapStripeSubStatus(obj?.status);
      break;
    case "invoice.paid":
      // A trial starts with a $0 invoice that is "paid" at once: that is not a paying school. Only real money
      // makes it active; the subscription events carry the trialing status.
      nextStatus = (obj?.amount_paid ?? 0) > 0 ? "active" : undefined;
      break;
    case "invoice.payment_failed":
      nextStatus = "past_due";
      break;
    case "customer.subscription.deleted":
      nextStatus = "canceled";
      break;
    default:
      return NextResponse.json({ ok: true, ignored: true, eventType: event.type ?? "unknown" });
  }

  // Stripe can deliver late, twice or out of order, so an event only tells us something changed. What we save is
  // the school's subscription as Stripe has it now; the event itself is used only if Stripe refuses to answer (a key without read access).
  const org = await loadBillingOrg({ id: organizationId });
  if (!org) return NextResponse.json({ ok: true, ignored: true, reason: "Unknown school" });
  const customer = typeof obj?.customer === "string" && obj.customer.startsWith("cus_") ? obj.customer : null;
  const now = await lookUpSubscription(organizationId, [customer, org.stripeCustomerId]);
  // Stripe is having trouble: ask it to send this again later rather than trust a possibly stale event.
  if (!now.ok && now.outage) return NextResponse.json({ ok: false, error: "Stripe unavailable, retry" }, { status: 503 });
  if (now.ok && now.sub) {
    await applySubscription(organizationId, now.sub);
    nextStatus = liveStatus(now.sub.status) ?? undefined;
  } else if (now.ok) {
    // Nothing live: over if it ever started; otherwise (a checkout that never completed) leave it unfinished.
    nextStatus = org.stripeCustomerId || event.type === "customer.subscription.deleted" ? "canceled" : undefined;
    if (nextStatus) await updateOrganizationSubscription(organizationId, { subscriptionStatus: nextStatus });
  } else {
    await recordEvent("error", "subscription webhook", `could not check with Stripe, used the event: ${now.message}`);
    if (nextStatus && nextStatus !== "canceled" && customer) {
      const isSub = event.type?.startsWith("customer.subscription.");
      await applySubscription(organizationId, { id: "", status: nextStatus, customer, items: obj?.items, trial_end: isSub ? obj?.trial_end : undefined, cancel_at_period_end: isSub ? obj?.cancel_at_period_end : true });
    } else if (nextStatus) {
      await updateOrganizationSubscription(organizationId, { subscriptionStatus: nextStatus });
    }
  }

  // Why a school canceled (Stripe's billing portal asks when "cancellation reasons" is turned on).
  const cd = obj?.cancellation_details;
  const canceling = event.type === "customer.subscription.deleted" || obj?.cancel_at_period_end === true;
  // Not when it's about an old subscription and the school has a new one.
  const aboutCurrent = !now.ok || !now.sub || (now.sub.id === obj?.id && !!now.sub.cancel_at_period_end);
  if ((event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") && canceling && aboutCurrent) {
    const upd: Record<string, string | null> = {
      canceled_at: new Date(typeof obj?.canceled_at === "number" ? obj.canceled_at * 1000 : Date.now()).toISOString(),
    };
    if (cd?.feedback) upd.cancel_reason = String(cd.feedback).slice(0, 60);
    if (cd?.comment) upd.cancel_comment = String(cd.comment).slice(0, 1000);
    const { error } = await createServiceClient().from("organizations").update(upd).eq("id", organizationId);
    if (error) { console.error("[billing/webhook] could not save cancellation", error.message); await recordEvent("error", "subscription webhook", `could not save cancellation: ${error.message}`); }
  }
  return NextResponse.json({
    ok: true,
    eventType: event.type,
    organizationId,
    planTier: planTier ?? null,
    subscriptionStatus: nextStatus,
  });
}
