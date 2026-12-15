import test from "node:test";
import assert from "node:assert/strict";
import { checkSolo, defaultExpiry, isDate, type EndorsementRecord } from "../src/lib/training/endorsements";

const solo = (issuedOn: string, expiresOn: string | null, extra: Partial<EndorsementRecord> = {}): EndorsementRecord => ({
  id: Math.random().toString(36), studentId: "s1", kind: "solo", label: null, aircraft: "C172", issuedOn, expiresOn, cfiName: null, notes: null, revoked: false, ...extra,
});

test("default expirations: 90 days, and calendar months end on the last day of the month", () => {
  assert.equal(defaultExpiry("solo", "2026-12-15"), "2027-03-15");
  assert.equal(defaultExpiry("solo_class_b", "2026-01-01"), "2026-04-01");
  assert.equal(defaultExpiry("flight_review", "2025-03-10"), "2027-03-31");
  assert.equal(defaultExpiry("practical_test", "2026-12-15"), "2027-02-28");
  assert.equal(defaultExpiry("practical_test", "2027-12-31"), "2028-02-29");
  assert.equal(defaultExpiry("tailwheel", "2026-12-15"), null);
  assert.equal(defaultExpiry("solo", "not a date"), null);
  assert.ok(isDate("2026-02-28"));
  assert.ok(!isDate("2026-02-30"));
});

test("solo: blocks only on a known-expired endorsement or medical", () => {
  const base = { studentName: "Maria Lopez", medicalExpiresAt: "2028-01-31", today: "2026-12-15" };
  // Nothing on file: warn, don't block (schools that haven't entered endorsements still work).
  const none = checkSolo({ ...base, endorsements: [], date: "2026-12-16" });
  assert.equal(none.block, null);
  assert.deepEqual(none.warnings, ["No solo endorsement on file"]);

  // Current on the flight date, last valid day inclusive.
  const cur = [solo("2026-10-01", "2026-12-28")];
  assert.equal(checkSolo({ ...base, endorsements: cur, date: "2026-12-28" }).block, null);
  assert.equal(checkSolo({ ...base, endorsements: cur, date: "2026-12-28" }).solo.state, "soon");

  // A flight booked after the endorsement runs out is blocked, even though it's current today.
  const later = checkSolo({ ...base, endorsements: cur, date: "2026-12-29" });
  assert.match(later.block ?? "", /^Maria's solo endorsement expires Dec 28, 2026, before this flight/);

  // Already expired.
  const old = checkSolo({ ...base, endorsements: [solo("2026-08-01", "2026-10-30")], date: "2026-12-16" });
  assert.match(old.block ?? "", /expired Oct 30, 2026/);

  // Renewal wins over the expired one; a revoked endorsement doesn't count.
  assert.equal(checkSolo({ ...base, endorsements: [solo("2026-08-01", "2026-10-30"), solo("2026-12-15", "2027-03-15")], date: "2026-12-16" }).block, null);
  assert.equal(checkSolo({ ...base, endorsements: [solo("2026-12-15", "2027-03-15", { revoked: true })], date: "2026-12-16" }).solo.state, "missing");

  // Not yet signed on the flight date (signed later) doesn't count for that date.
  assert.ok(checkSolo({ ...base, endorsements: [solo("2026-12-20", "2027-03-20")], date: "2026-12-16" }).block);

  // Other endorsement kinds don't make someone current for solo.
  assert.equal(checkSolo({ ...base, endorsements: [solo("2026-12-01", null, { kind: "tailwheel" })], date: "2026-12-16" }).solo.state, "missing");
});

test("solo: medical", () => {
  const base = { studentName: "Sam", endorsements: [solo("2026-12-01", "2027-03-01")], today: "2026-12-15" };
  assert.match(checkSolo({ ...base, medicalExpiresAt: "2026-12-01", date: "2026-12-16" }).block ?? "", /^Sam's medical expired Dec 1, 2026/);
  assert.match(checkSolo({ ...base, medicalExpiresAt: "2026-12-20", date: "2026-12-21" }).block ?? "", /medical expires Dec 20, 2026, before this flight/);
  const soon = checkSolo({ ...base, medicalExpiresAt: "2026-12-20", date: "2026-12-16" });
  assert.equal(soon.block, null);
  assert.deepEqual(soon.warnings, ["Medical expires Dec 20, 2026"]);
  // No medical date on file: no block and no board warning (most schools haven't entered them).
  const missing = checkSolo({ ...base, medicalExpiresAt: null, date: "2026-12-16" });
  assert.equal(missing.block, null);
  assert.deepEqual(missing.warnings, []);
});
