import { NextResponse } from "next/server";
import { z } from "zod";
import { env } from "@/lib/env";

const CheckoutSchema = z.object({
  organizationId: z.string().min(1),
  planTier: z.enum(["starter", "pro", "fleet"]),
  customerEmail: z.string().email().optional(),
});

const PRICE_ENV_MAP = {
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
    const priceId = process.env[PRICE_ENV_MAP[parsed.data.planTier]];
    const baseUrl = env().APP_URL.replace(/\/+$/, "");

    if (!secretKey || !priceId) {
      return NextResponse.json({
        ok: true,
        mode: "preview",
        checkoutUrl: `${baseUrl}/admin/clients?billing_preview=${parsed.data.planTier}&org=${encodeURIComponent(parsed.data.organizationId)}`,
        message: "Stripe keys not yet set; returning local billing preview URL.",
      });
    }

    const params = new URLSearchParams({
      mode: "subscription",
      success_url: `${baseUrl}/admin/clients?checkout=success&org=${encodeURIComponent(parsed.data.organizationId)}`,
      cancel_url: `${baseUrl}/admin/clients?checkout=canceled&org=${encodeURIComponent(parsed.data.organizationId)}`,
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      "metadata[organizationId]": parsed.data.organizationId,
      "metadata[planTier]": parsed.data.planTier,
    });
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
