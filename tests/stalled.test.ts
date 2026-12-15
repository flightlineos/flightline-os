import test from "node:test";
import assert from "node:assert/strict";
import { isStalled } from "../src/lib/training/stalled";


test("stalled: 14+ days since the last lesson and nothing booked", () => {
  assert.equal(isStalled({ daysSinceFlown: 14, nextBooked: null }), true);
  assert.equal(isStalled({ daysSinceFlown: 13, nextBooked: null }), false);
  assert.equal(isStalled({ daysSinceFlown: 40, nextBooked: "2026-12-20" }), false);
  assert.equal(isStalled({ daysSinceFlown: null, nextBooked: null }), true);
});
