import "server-only";
import { encodeForm, verifyStripeSignature } from "./stripe-core";

export { verifyStripeSignature };

/** Minimal Stripe REST client (form-encoded, like the rest of the app). STRIPE_API_BASE exists only for local tests. */
export type StripeError = { message?: string; code?: string; decline_code?: string; payment_intent?: { id: string; status: string } };
export type StripeResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string; error?: StripeError };

export function stripeConfigured(): boolean {
  return !!process.env.STRIPE_SECRET_KEY;
}

export async function stripe<T>(
  method: "GET" | "POST",
  path: string,
  params: Record<string, unknown> = {},
  opts: { account?: string; idempotencyKey?: string } = {},
): Promise<StripeResult<T>> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return { ok: false, status: 0, message: "Stripe isn't configured" };
  const base = (process.env.STRIPE_API_BASE || "https://api.stripe.com").replace(/\/+$/, "");
  const qs = encodeForm(params).toString();
  const url = `${base}/v1/${path}${method === "GET" && qs ? `?${qs}` : ""}`;
  try {
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Stripe-Version": "2025-03-31.basil",
        ...(opts.account ? { "Stripe-Account": opts.account } : {}),
        ...(opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
      },
      body: method === "POST" ? qs : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as T & { error?: StripeError };
    if (!res.ok) return { ok: false, status: res.status, message: body.error?.message ?? `Stripe error ${res.status}`, error: body.error };
    return { ok: true, data: body };
  } catch (e) {
    return { ok: false, status: 0, message: e instanceof Error ? e.message : "Stripe request failed" };
  }
}
