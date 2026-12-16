import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { updateOrganizationSubscription, type PlanTier, type SubscriptionStatus } from "@/lib/saas/store";
import { createServiceClient } from "@/lib/supabase/service";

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
  if (raw === "flat") return "starter";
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

  let event: {
    type?: string;
    data?: {
      object?: {
        id?: string;
        status?: string;
        payment_status?: string;
        trial_end?: number | null;
        customer?: string;
        metadata?: Record<string, string | undefined>;
        subscription_details?: { metadata?: Record<string, string | undefined> };
      };
    };
  };

  try {
    event = JSON.parse(rawBody) as typeof event;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  const obj = event.data?.object;
  const metadata = obj?.metadata ?? obj?.subscription_details?.metadata ?? {};
  const organizationId = metadata.organizationId;
  const planTier = parsePlanTier(metadata.planTier);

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
      nextStatus = "active";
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
    if (error) console.error("[billing/webhook] could not save customer id", error.message);
  }

  // Keep the trial end date (for the "trial ends in a week" email). A changed trial end resets the reminder.
  if ((event.type === "customer.subscription.created" || event.type === "customer.subscription.updated") && typeof obj?.trial_end === "number") {
    const trialEndsAt = new Date(obj.trial_end * 1000).toISOString();
    const svc = createServiceClient();
    const { data: cur } = await svc.from("organizations").select("trial_ends_at").eq("id", organizationId).maybeSingle();
    if (cur && (!cur.trial_ends_at || Date.parse(String(cur.trial_ends_at)) !== Date.parse(trialEndsAt))) {
      const { error } = await svc.from("organizations").update({ trial_ends_at: trialEndsAt, trial_reminder_sent_at: null }).eq("id", organizationId);
      if (error) console.error("[billing/webhook] could not save trial end", error.message);
    }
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
