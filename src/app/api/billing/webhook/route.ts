import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { updateOrganizationSubscription, type PlanTier, type SubscriptionStatus } from "@/lib/saas/store";
import { createServiceClient } from "@/lib/supabase/service";
import { recordEvent } from "@/lib/founder/events";
import { stripePriceFor } from "@/lib/saas/plan";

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

function tierForPrice(priceId: string): PlanTier | undefined {
  if (priceId === stripePriceFor("starter")) return "starter";
  if (priceId === stripePriceFor("pro")) return "pro";
  return undefined;
}

function parsePlanTier(raw: unknown): PlanTier | undefined {
  if (typeof raw !== "string") return undefined;
  if (raw === "flat") return "pro"; // the old single $249 plan
  return (VALID_TIERS as string[]).includes(raw) ? (raw as PlanTier) : undefined;
}

function mapStripeSubStatus(raw: unknown): SubscriptionStatus | undefined {
  switch (raw) {
    case "trialing":
      return "trialing";
    case "active":
      return "active";
    case "past_due":
    case "unpaid":
      return "past_due";
    case "canceled":
    case "incomplete_expired":
      return "canceled";
    default:
      return undefined;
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
      nextStatus = mapStripeSubStatus(obj?.status) ?? (obj?.trial_end ? "trialing" : "active");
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

  // Remember the school's Stripe customer so admins can open Stripe's billing portal (card, invoices, cancel).
  if (typeof obj?.customer === "string" && obj.customer.startsWith("cus_")) {
    const { error } = await createServiceClient().from("organizations").update({ stripe_customer_id: obj.customer }).eq("id", organizationId);
    if (error) { console.error("[billing/webhook] could not save customer id", error.message); await recordEvent("error", "subscription webhook", `could not save customer id: ${error.message}`); }
  }

  // Keep the trial end date (for the "trial ends in a week" email). A changed trial end resets the reminder.
  if ((event.type === "customer.subscription.created" || event.type === "customer.subscription.updated") && typeof obj?.trial_end === "number") {
    const trialEndsAt = new Date(obj.trial_end * 1000).toISOString();
    const svc = createServiceClient();
    const { data: cur } = await svc.from("organizations").select("trial_ends_at").eq("id", organizationId).maybeSingle();
    if (cur && (!cur.trial_ends_at || Date.parse(String(cur.trial_ends_at)) !== Date.parse(trialEndsAt))) {
      const { error } = await svc.from("organizations").update({ trial_ends_at: trialEndsAt, trial_reminder_sent_at: null }).eq("id", organizationId);
      if (error) { console.error("[billing/webhook] could not save trial end", error.message); await recordEvent("error", "subscription webhook", `could not save trial end: ${error.message}`); }
    }
  }

  // Why a school canceled (Stripe's billing portal asks when "cancellation reasons" is turned on).
  const cd = obj?.cancellation_details;
  const canceling = event.type === "customer.subscription.deleted" || obj?.cancel_at_period_end === true;
  if ((event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") && canceling) {
    const upd: Record<string, string | null> = {
      canceled_at: new Date(typeof obj?.canceled_at === "number" ? obj.canceled_at * 1000 : Date.now()).toISOString(),
    };
    if (cd?.feedback) upd.cancel_reason = String(cd.feedback).slice(0, 60);
    if (cd?.comment) upd.cancel_comment = String(cd.comment).slice(0, 1000);
    const { error } = await createServiceClient().from("organizations").update(upd).eq("id", organizationId);
    if (error) { console.error("[billing/webhook] could not save cancellation", error.message); await recordEvent("error", "subscription webhook", `could not save cancellation: ${error.message}`); }
  }
  // They changed their mind before the period ended: clear it.
  if (event.type === "customer.subscription.updated" && obj?.cancel_at_period_end === false && obj?.status !== "canceled") {
    await createServiceClient().from("organizations").update({ canceled_at: null, cancel_reason: null, cancel_comment: null }).eq("id", organizationId).not("canceled_at", "is", null);
  }

  await updateOrganizationSubscription(organizationId, {
    planTier,
    subscriptionStatus: nextStatus,
  });

  return NextResponse.json({
    ok: true,
    eventType: event.type,
    organizationId,
    planTier: planTier ?? null,
    subscriptionStatus: nextStatus,
  });
}
