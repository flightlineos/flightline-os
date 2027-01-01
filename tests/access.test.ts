import { test } from "node:test";
import assert from "node:assert/strict";
import { accessBlock, liveStatus, pickLiveSubscription, trialTerms } from "../src/lib/saas/access";

const org = (status: string, stripeCustomerId: string | null, tenantKey = "org_x") => ({ tenantKey, status, stripeCustomerId });

test("access: a signup that never finished checkout is blocked, a linked or hand-activated school isn't", () => {
  assert.equal(accessBlock(org("trialing", null), true), "unfinished");
  assert.equal(accessBlock(org("trialing", "cus_1"), true), null);
  assert.equal(accessBlock(org("active", null), true), null); // set active by hand
  assert.equal(accessBlock(org("past_due", "cus_1"), true), null);
  assert.equal(accessBlock(org("canceled", "cus_1"), true), "canceled");
  assert.equal(accessBlock(org("trialing", null), false), null); // Stripe off (local preview)
  assert.equal(accessBlock(org("trialing", null, "demo_1"), true), null);
});

test("access: Stripe statuses; incomplete never counts as a trial or a paying school", () => {
  assert.equal(liveStatus("trialing"), "trialing");
  assert.equal(liveStatus("unpaid"), "past_due");
  assert.equal(liveStatus("paused"), "past_due");
  for (const s of ["incomplete", "incomplete_expired", "canceled", undefined, "new_status"]) assert.equal(liveStatus(s), null);
});

test("access: the newest live subscription of this school wins, never another school's or a dead one", () => {
  const sub = (id: string, status: string, created: number, organizationId = "o1") => ({ id, status, created, customer: "cus_1", metadata: { organizationId } });
  assert.equal(pickLiveSubscription([sub("a", "canceled", 9), sub("b", "active", 5), sub("c", "trialing", 7, "o2")], "o1")?.id, "b");
  assert.equal(pickLiveSubscription([sub("a", "canceled", 9), sub("d", "incomplete", 10)], "o1"), null);
  assert.equal(pickLiveSubscription([], "o1"), null);
});

test("access: new schools get the full trial, returning ones only what's left of theirs", () => {
  const now = Date.parse("2026-12-27T12:00:00Z");
  assert.deepEqual(trialTerms("unfinished", null, now), { kind: "full" });
  assert.deepEqual(trialTerms("canceled", null, now), { kind: "none" });
  assert.deepEqual(trialTerms("canceled", "2026-12-01T00:00:00Z", now), { kind: "none" });
  assert.deepEqual(trialTerms("canceled", "2026-12-28T12:00:00Z", now), { kind: "none" }); // too close for Stripe
  assert.deepEqual(trialTerms("canceled", "2027-01-10T00:00:00Z", now), { kind: "remaining", endsAtMs: Date.parse("2027-01-10T00:00:00Z") });
});
