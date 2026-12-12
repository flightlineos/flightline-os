import crypto from "node:crypto";

/** Stripe's form encoding: nested objects as a[b][c]=v, arrays as a[0][b]=v. */
export function encodeForm(params: Record<string, unknown>, prefix = "", out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => (typeof item === "object" ? encodeForm(item as Record<string, unknown>, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(item))));
    else if (typeof v === "object") encodeForm(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

/** Verifies a Stripe-Signature header (v1 HMAC, 5-minute tolerance). */
export function verifyStripeSignature(rawBody: string, header: string | null, secret: string, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.trim());
  const t = parts.find((p) => p.startsWith("t="))?.slice(2);
  const sigs = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3)).filter(Boolean);
  if (!t || sigs.length === 0) return false;
  if (!Number.isFinite(Number(t)) || Math.abs(nowSec - Number(t)) > 300) return false;
  const expected = Buffer.from(crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`, "utf8").digest("hex"));
  return sigs.some((s) => {
    const b = Buffer.from(s);
    return b.length === expected.length && crypto.timingSafeEqual(b, expected);
  });
}

/** "Visa ••4242" */
export function cardLabel(card: { brand?: string | null; last4?: string | null } | null | undefined): string {
  const names: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "Amex", discover: "Discover", diners: "Diners", jcb: "JCB", unionpay: "UnionPay" };
  const b = card?.brand ? names[card.brand] ?? card.brand.charAt(0).toUpperCase() + card.brand.slice(1) : "Card";
  return card?.last4 ? `${b} ••${card.last4}` : b;
}

/**
 * What auto-pay charges after a flight: the flight's cost, but never more than the student owes
 * (credit is used first) or one payment's cap. 0 when it's under Stripe's 50¢ minimum.
 */
export function autopayAmountCents(flightCents: number, balanceCents: number, maxCents: number): number {
  const amount = Math.min(flightCents, balanceCents, maxCents);
  return amount >= 50 ? amount : 0;
}
