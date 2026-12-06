import { NextResponse } from "next/server";
import { z } from "zod";
import { env } from "@/lib/env";

const CheckoutSchema = z.object({
  organizationId: z.string().min(1),
  planTier: z.enum(["flat", "starter", "pro", "fleet"]).default("flat"),
  customerEmail: z.string().email().optional(),
  trialDays: z.number().int().min(0).max(60).optional(),
  successPath: z.string().startsWith("/").optional(),
  cancelPath: z.string().startsWith("/").optional(),
});

const PRICE_ENV_MAP = {
  flat: "STRIPE_PRICE_FLAT",
  starter: "STRIPE_PRICE_STARTER",
  pro: "STRIPE_PRICE_PRO",
  fleet: "STRIPE_PRICE_FLEET",
} as const;

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = CheckoutSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid checkout request" }, { status: 400 });
    }

    const secretKey = process.env.STRIPE_SECRET_KEY;
    const priceId = process.env[PRICE_ENV_MAP[parsed.data.planTier]] || process.env.STRIPE_PRICE_FLAT;
    const introCoupon = process.env.STRIPE_INTRO_COUPON_ID;
    const baseUrl = env().APP_URL.replace(/\/+$/, "");
    const trialDays = parsed.data.trialDays ?? 14;

    const successUrl = `${baseUrl}${parsed.data.successPath ?? "/admin/clients"}?checkout=success&org=${encodeURIComponent(parsed.data.organizationId)}`;
    const cancelUrl = `${baseUrl}${parsed.data.cancelPath ?? "/trial"}?checkout=canceled&org=${encodeURIComponent(parsed.data.organizationId)}`;

    if (!secretKey || !priceId) {
      return NextResponse.json({
        ok: true,
        mode: "preview",
        checkoutUrl: `${baseUrl}/trial?activated=1&org=${encodeURIComponent(parsed.data.organizationId)}`,
        message: "Stripe keys not yet set; local 14-day trial activated in preview mode.",
      });
    }

    const params = new URLSearchParams({
      mode: "subscription",
      success_url: successUrl,
      cancel_url: cancelUrl,
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      "metadata[organizationId]": parsed.data.organizationId,
      "metadata[planTier]": parsed.data.planTier,
      "subscription_data[metadata][organizationId]": parsed.data.organizationId,
    });

    if (trialDays > 0) {
      params.set("subscription_data[trial_period_days]", String(trialDays));
    }
    if (introCoupon && parsed.data.planTier === "flat") {
      params.set("discounts[0][coupon]", introCoupon);
    }
    if (parsed.data.customerEmail) {
      params.set("customer_email", parsed.data.customerEmail);
    }

    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });

    const session = (await stripeRes.json()) as { url?: string; error?: { message?: string } };
    if (!stripeRes.ok || !session.url) {
      return NextResponse.json(
        { ok: false, error: session.error?.message || "Failed to create Stripe session" },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, mode: "live", checkoutUrl: session.url });
  } catch (err) {
    console.error("[billing/checkout] error", err);
    return NextResponse.json({ ok: false, error: "Billing checkout failed" }, { status: 500 });
  }
}
