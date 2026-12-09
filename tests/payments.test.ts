import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { encodeForm, verifyStripeSignature } from "../src/lib/payments/stripe-core";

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
