import { NextResponse } from "next/server";
import { recordCheckoutPayment, recordLostDispute, recordRefunds, syncAccount } from "@/lib/payments/connect";
import { verifyStripeSignature } from "@/lib/payments/stripe";
import { recordAutopayIntent, recordAutopaySetup } from "@/lib/payments/autopay";
import { errorText, recordEvent } from "@/lib/founder/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stripe Connect webhook ("Events on Connected accounts"), signed with STRIPE_CONNECT_WEBHOOK_SECRET.
 * Every handler is idempotent, so Stripe's retries are harmless. A 500 makes Stripe retry later.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const raw = await req.text();
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), secret)) return NextResponse.json({ error: "bad signature" }, { status: 400 });

  let event: { type?: string; account?: string; data?: { object?: Record<string, unknown> } };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  await recordEvent("stripe", "student payments", String(event.type ?? "event"));
  const account = event.account;
  const obj = event.data?.object ?? {};
  if (!account) return NextResponse.json({ ok: true, ignored: "not a connected-account event" });

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        if (obj.mode === "setup") await recordAutopaySetup(account, obj as Parameters<typeof recordAutopaySetup>[1]);
        else await recordCheckoutPayment(account, obj as Parameters<typeof recordCheckoutPayment>[1]);
        break;
      case "payment_intent.succeeded":
        await recordAutopayIntent(account, obj as Parameters<typeof recordAutopayIntent>[1]);
        break;
      case "charge.refunded":
        await recordRefunds(account, obj as Parameters<typeof recordRefunds>[1]);
        break;
      case "charge.dispute.closed":
        await recordLostDispute(account, obj as Parameters<typeof recordLostDispute>[1]);
        break;
      case "account.updated":
        await syncAccount(account);
        break;
    }
  } catch (e) {
    console.error("[payments/webhook]", event.type, e);
    await recordEvent("error", `card payments webhook ${event.type}`, errorText(e));
    return NextResponse.json({ error: "retry" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
