import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { autopayAmountCents, cardLabel, encodeForm, verifyStripeSignature } from "../src/lib/payments/stripe-core";

const sign = (body: string, secret: string, t: number) => `t=${t},v1=${crypto.createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;

test("Stripe webhook signatures: valid, tampered, wrong secret, stale", () => {
  const body = JSON.stringify({ type: "checkout.session.completed" });
  const now = 1_800_000_000;
  assert.equal(verifyStripeSignature(body, sign(body, "whsec_a", now), "whsec_a", now), true);
  assert.equal(verifyStripeSignature(body + " ", sign(body, "whsec_a", now), "whsec_a", now), false);
  assert.equal(verifyStripeSignature(body, sign(body, "whsec_b", now), "whsec_a", now), false);
  assert.equal(verifyStripeSignature(body, sign(body, "whsec_a", now - 600), "whsec_a", now), false);
  assert.equal(verifyStripeSignature(body, null, "whsec_a", now), false);
  assert.equal(verifyStripeSignature(body, `t=${now},v1=,v0=abc`, "whsec_a", now), false);
});

test("Stripe form encoding handles nested objects and arrays of objects", () => {
  const q = encodeForm({
    mode: "payment", skip: undefined,
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: 15000 } }],
    metadata: { fl_student: "abc" },
  });
  assert.equal(q.get("mode"), "payment");
  assert.equal(q.has("skip"), false);
  assert.equal(q.get("line_items[0][quantity]"), "1");
  assert.equal(q.get("line_items[0][price_data][unit_amount]"), "15000");
  assert.equal(q.get("metadata[fl_student]"), "abc");
});

test("auto-pay card labels", () => {
  assert.equal(cardLabel({ brand: "visa", last4: "4242" }), "Visa ••4242");
  assert.equal(cardLabel({ brand: "amex", last4: "0005" }), "Amex ••0005");
  assert.equal(cardLabel({ brand: "cartes_bancaires", last4: "1111" }), "Cartes_bancaires ••1111");
  assert.equal(cardLabel(null), "Card");
});

test("auto-pay charges the flight, never more than owed, credit first", () => {
  const MAX = 2_000_000;
  assert.equal(autopayAmountCents(31500, 31500, MAX), 31500); // normal flight
  assert.equal(autopayAmountCents(31500, 50000, MAX), 31500); // older balance isn't swept up
  assert.equal(autopayAmountCents(31500, 10000, MAX), 10000); // $215 of credit used first
  assert.equal(autopayAmountCents(31500, -5000, MAX), 0); // prepaid: nothing to charge
  assert.equal(autopayAmountCents(40, 40, MAX), 0); // under Stripe's 50¢ minimum
  assert.equal(autopayAmountCents(0, 31500, MAX), 0); // fully discounted flight
  assert.equal(autopayAmountCents(3_000_000, 3_000_000, MAX), MAX); // capped
});
