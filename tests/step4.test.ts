import test from "node:test";
import assert from "node:assert/strict";
import { BookInput, CancelInput, CheckInInput, UpdateInput } from "../src/lib/flights/schemas";
import { mapDbError } from "../src/lib/flights/errors";
import { applyAttemptLimit, backoffSeconds, classifyStatus, MAX_ATTEMPTS, validateWebhookUrl } from "../src/lib/outbox/policy";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const t0 = "2030-06-01T14:00:00-05:00";
const t1 = "2030-06-01T16:00:00-05:00";

test("booking shape rules mirror the DB constraint", () => {
  const ok = (v: object) => BookInput.safeParse({ startTime: t0, endTime: t1, ...v }).success;
  assert.equal(ok({ flightType: "dual", aircraftId: U(1), cfiId: U(2), studentId: U(3), estimatedTachHours: 1.5 }), true);
  assert.equal(ok({ flightType: "dual", aircraftId: U(1), studentId: U(3), estimatedTachHours: 1.5 }), false); // no CFI
  assert.equal(ok({ flightType: "solo", aircraftId: U(1), studentId: U(3), estimatedTachHours: 1 }), true);
  assert.equal(ok({ flightType: "solo", aircraftId: U(1), cfiId: U(2), studentId: U(3), estimatedTachHours: 1 }), false); // unsupervised + cfi
  assert.equal(ok({ flightType: "solo", aircraftId: U(1), cfiId: U(2), soloSupervision: true, estimatedTachHours: 1 }), true);
  assert.equal(ok({ flightType: "solo", aircraftId: U(1), soloSupervision: true, estimatedTachHours: 1 }), false); // supervised, no CFI
  assert.equal(ok({ flightType: "ground", cfiId: U(2), studentId: U(3) }), true);
  assert.equal(ok({ flightType: "sim", cfiId: U(2), aircraftId: U(1), estimatedTachHours: 1 }), false); // sim with aircraft
  assert.equal(ok({ flightType: "dual", aircraftId: U(1), cfiId: U(2) }), false); // missing estimate
});

test("booking time rules", () => {
  const base = { flightType: "ground", cfiId: U(2) };
  assert.equal(BookInput.safeParse({ ...base, startTime: t1, endTime: t0 }).success, false);
  assert.equal(BookInput.safeParse({ ...base, startTime: t0, endTime: "2030-06-02T14:00:00-05:00" }).success, false); // > 12h
  assert.equal(BookInput.safeParse({ ...base, startTime: "tomorrow", endTime: t1 }).success, false);
  const r = BookInput.safeParse({ flightType: "dual", startTime: t0, endTime: t1 });
  assert.equal(r.success, false);
  if (!r.success) assert.ok(r.error.flatten().fieldErrors.aircraftId?.length);
});

test("update needs at least one change and a sane time order", () => {
  assert.equal(UpdateInput.safeParse({ reservationId: U(9) }).success, false);
  assert.equal(UpdateInput.safeParse({ reservationId: U(9), notes: "x" }).success, true);
  assert.equal(UpdateInput.safeParse({ reservationId: U(9), startTime: t1, endTime: t0 }).success, false);
  assert.equal(UpdateInput.safeParse({ reservationId: "nope", notes: "x" }).success, false);
});

test("check-in input: meter precision, squawk defaults, limits", () => {
  const good = CheckInInput.safeParse({ reservationId: U(1), hobbsEnd: 1001.5, tachEnd: 901.3, squawks: [{ description: " Brake spongy " }] });
  assert.equal(good.success, true);
  if (good.success) {
    assert.equal(good.data.squawks[0].severity, "minor");
    assert.equal(good.data.squawks[0].description, "Brake spongy");
  }
  assert.equal(CheckInInput.safeParse({ reservationId: U(1), hobbsEnd: 1001.55, tachEnd: 901.3 }).success, false);
  assert.equal(CheckInInput.safeParse({ reservationId: U(1), hobbsEnd: -1, tachEnd: 1 }).success, false);
  assert.equal(CheckInInput.safeParse({ reservationId: U(1), cfiMinutes: 2000 }).success, false);
  assert.equal(CheckInInput.safeParse({ reservationId: U(1) }).success, true); // ground/sim: no meters
  assert.equal(CheckInInput.safeParse({ reservationId: U(1), squawks: [{ description: "x", severity: "bogus" }] }).success, false);
  assert.equal(CancelInput.safeParse({ reservationId: U(1), reason: "x".repeat(501) }).success, false);
});

test("DB errors map to stable codes", () => {
  assert.deepEqual(mapDbError({ message: "MAINT_100HR: N172 has 0.7 tach hrs to 100-hr; flight needs 1.5" }), {
    code: "MAINT_100HR",
    message: "N172 has 0.7 tach hrs to 100-hr; flight needs 1.5",
  });
  assert.equal(mapDbError({ message: "AIRCRAFT_UNAVAILABLE: N1 is grounded (oil)" }).code, "AIRCRAFT_UNAVAILABLE");
  assert.equal(mapDbError({ message: "ALREADY_CHECKED_IN: this reservation is already checked in" }).code, "ALREADY_CHECKED_IN");
  assert.equal(mapDbError({ code: "23P01", message: 'conflicting key value violates exclusion constraint "reservations_no_aircraft_overlap"' }).code, "AIRCRAFT_CONFLICT");
  assert.equal(mapDbError({ code: "23P01", message: "x", details: "reservations_no_cfi_overlap" }).code, "CFI_CONFLICT");
  assert.equal(mapDbError({ code: "23P01", message: 'violates exclusion constraint "reservations_no_student_overlap"' }).code, "STUDENT_CONFLICT");
  assert.equal(mapDbError({ code: "23514", message: 'violates check constraint "reservations_resource_shape"' }).code, "INVALID_RESOURCES");
  assert.equal(mapDbError({ code: "23503", message: "fk" }).code, "INVALID_REFERENCE");
  assert.equal(mapDbError({ code: "42501", message: "new row violates row-level security policy" }).code, "FORBIDDEN");
  assert.equal(mapDbError({ code: "XX000", message: "secret internals" }).message.includes("secret"), false);
  assert.equal(mapDbError(null).code, "DB_ERROR");
});

test("webhook URL allowlist (SSRF guard)", () => {
  const ok = (u: string, extra: string[] = []) => validateWebhookUrl(u, extra).ok;
  assert.equal(ok("https://services.leadconnectorhq.com/hooks/abc/webhook-trigger/def"), true);
  assert.equal(ok("https://hooks.gohighlevel.com/x"), true);
  assert.equal(ok("http://services.leadconnectorhq.com/hooks/x"), false); // not https
  assert.equal(ok("https://evil.com/hooks/x"), false);
  assert.equal(ok("https://leadconnectorhq.com.evil.com/x"), false); // suffix trick
  assert.equal(ok("https://notleadconnectorhq.com/x"), false);
  assert.equal(ok("https://user:pw@services.leadconnectorhq.com/x"), false);
  assert.equal(ok("https://services.leadconnectorhq.com:8443/x"), false);
  assert.equal(ok("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(ok("https://127.0.0.1/x"), false);
  assert.equal(ok("https://localhost/x"), false);
  assert.equal(ok("https://[::1]/x"), false);
  assert.equal(ok("not a url"), false);
  assert.equal(ok("https://hooks.myagency.com/x"), false);
  assert.equal(ok("https://hooks.myagency.com/x", ["hooks.myagency.com"]), true); // explicit white-label allow
});

test("retry policy", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(backoffSeconds), [60, 120, 240, 480, 960, 1920, 3600, 3600]);
  assert.equal(classifyStatus(200).kind, "sent");
  assert.equal(classifyStatus(204).kind, "sent");
  assert.equal(classifyStatus(500).kind, "retry");
  assert.equal(classifyStatus(429).kind, "retry");
  assert.equal(classifyStatus(408).kind, "retry");
  assert.equal(classifyStatus(404).kind, "failed");
  assert.equal(classifyStatus(302).kind, "failed"); // redirects are never followed
  assert.equal(applyAttemptLimit({ kind: "retry", error: "HTTP 500" }, MAX_ATTEMPTS - 1).kind, "retry");
  assert.equal(applyAttemptLimit({ kind: "retry", error: "HTTP 500" }, MAX_ATTEMPTS).kind, "failed");
  assert.equal(applyAttemptLimit({ kind: "sent" }, MAX_ATTEMPTS).kind, "sent");
});
