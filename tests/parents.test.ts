import test from "node:test";
import assert from "node:assert/strict";
import { makeParentToken, readParentToken } from "../src/lib/parents/token";
import { isStalled } from "../src/lib/training/stalled";

const SECRET = "x".repeat(40);
const ID = "0b0e7e7a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

test("parent links: round trip, and any tampering is rejected", () => {
  const t = makeParentToken(ID, 3, SECRET);
  assert.deepEqual(readParentToken(t, SECRET), { personId: ID, version: 3 });
  assert.equal(readParentToken(t, "y".repeat(40)), null); // other secret
  assert.equal(readParentToken(t.replace(".3.", ".4."), SECRET), null); // bumped version
  const other = "1b0e7e7a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
  assert.equal(readParentToken(t.replace(ID, other), SECRET), null); // another student
  const sig = t.split(".")[2];
  assert.equal(readParentToken(t.slice(0, -1) + (sig.endsWith("A") ? "B" : "A"), SECRET), null);
  for (const bad of ["", "nope", `${ID}.1`, `${ID}.x.${sig}`, `../${t}`]) assert.equal(readParentToken(bad, SECRET), null);
  assert.equal(readParentToken(makeParentToken(ID.toUpperCase(), 1, SECRET), SECRET)?.personId, ID);
});

test("stalled: 14+ days since the last lesson and nothing booked", () => {
  assert.equal(isStalled({ daysSinceFlown: 14, nextBooked: null }), true);
  assert.equal(isStalled({ daysSinceFlown: 13, nextBooked: null }), false);
  assert.equal(isStalled({ daysSinceFlown: 40, nextBooked: "2026-12-20" }), false);
  assert.equal(isStalled({ daysSinceFlown: null, nextBooked: null }), true);
});
