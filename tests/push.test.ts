import test from "node:test";
import assert from "node:assert/strict";
import { bookingPush, groundedPush, studentSelfServePush, receiptPush, reminderPush, weatherHoldPush, type FlightFacts } from "../src/lib/push/messages";
import { isAllowedPushEndpoint } from "../src/lib/push/endpoint";

const TZ = "America/Chicago";
const start = Date.UTC(2026, 11, 15, 20, 0); // Tue Dec 15, 2:00 PM Chicago
const dual: FlightFacts = { id: "r1", flightType: "dual", startMs: start, timezone: TZ, tail: "N172SP", studentName: "Jamie Rivera", cfiName: "Sarah King" };

test("booking notifications read naturally for the student and the instructor", () => {
  assert.deepEqual(bookingPush("BOOKED", dual, "student"), { title: "Flight booked", body: "Dual in N172SP with Sarah King, Tue, Dec 15, 2:00 PM", url: "/", tag: "flight-r1" });
  assert.equal(bookingPush("CANCELED", dual, "cfi").body, "Dual in N172SP with Jamie Rivera, Tue, Dec 15, 2:00 PM");
  assert.equal(bookingPush("UPDATED", dual, "cfi").url, "/dispatch");
  assert.equal(bookingPush("BOOKED", { ...dual, flightType: "ground", tail: null, cfiName: null }, "student").body, "Ground lesson, Tue, Dec 15, 2:00 PM");
});

test("reminders, weather holds, receipts and groundings", () => {
  assert.equal(reminderPush(dual, "student").body, "Dual in N172SP with Sarah King at 2:00 PM. Check the weather and squawks.");
  assert.equal(weatherHoldPush(dual, "student").title, "Weather hold");
  assert.equal(weatherHoldPush(dual, "student").tag, "flight-r1"); // replaces the booking notification for the same flight
  assert.deepEqual(receiptPush({ reservationId: "r1", total: "$231.00", tail: "N172SP" }), { title: "Receipt", body: "$231.00 for your flight in N172SP.", url: "/receipt/r1", tag: "receipt-r1" });
  assert.equal(receiptPush({ reservationId: "r1", total: "$231.00", tail: null, autopay: { status: "paid", card: "Visa ••4242" } }).body, "$231.00 for your flight. Paid with your Visa ••4242.");
  assert.equal(receiptPush({ reservationId: "r1", total: "$231.00", tail: null, autopay: { status: "declined", card: "Visa ••4242" } }).title, "Card declined");
  const g = groundedPush({ tail: "N28PA", reason: "x".repeat(200) });
  assert.equal(g.title, "N28PA grounded");
  assert.ok(g.body.length <= 90 && g.body.endsWith("…"));
});

test("only real push services can be registered (our server POSTs to them)", () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/abc", "https://web.push.apple.com/QK1", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-par02p.notify.windows.com/w/?token=x"]) assert.equal(isAllowedPushEndpoint(ok), true, ok);
  for (const bad of ["http://fcm.googleapis.com/fcm/send/abc", "https://169.254.169.254/latest", "https://localhost/x", "https://fcm.googleapis.com.evil.com/x", "https://evilpush.apple.com.attacker.net/", "https://fcm.googleapis.com:8443/x", "https://user@fcm.googleapis.com/x", "not a url"]) assert.equal(isAllowedPushEndpoint(bad), false, bad);
});

test("front desk hears when a student books or cancels on their own", () => {
  assert.deepEqual(studentSelfServePush("BOOKED", dual), { title: "Student booked a flight", body: "Jamie Rivera: Dual in N172SP with Sarah King, Tue, Dec 15, 2:00 PM", url: "/dispatch", tag: "staff-flight-r1" });
  assert.equal(studentSelfServePush("CANCELED", { ...dual, studentName: null, cfiName: null, tail: null, flightType: "sim" }).body, "A student: Sim, Tue, Dec 15, 2:00 PM");
});
