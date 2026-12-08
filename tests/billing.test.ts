import test from "node:test";
import assert from "node:assert/strict";
import { defaultCfiMinutes, estimateCharges, money, parseDollars, type AircraftRates } from "../src/lib/billing/pricing";

const c172: AircraftRates = { tail: "N172FL", hourlyRateCents: 16500, billingBasis: "hobbs", fuelBilling: "wet", fuelPriceCentsPerGal: null };
const cfi = { name: "M. Miller", flightRateCents: 6000, groundRateCents: 5000 };

test("dual flight: aircraft on Hobbs + instructor defaulting to Hobbs time", () => {
  const e = estimateCharges({ flightType: "dual", aircraft: c172, hobbsDelta: 1.4, tachDelta: 1.2, instructor: cfi, cfiMinutes: null, scheduledMinutes: 120 });
  assert.deepEqual(e.lines.map((l) => [l.key, l.amountCents]), [["aircraft", 23100], ["instructor", 8400]]);
  assert.equal(e.totalCents, 31500);
});

test("tach basis, typed instructor minutes, solo never bills the instructor", () => {
  const tach = { ...c172, billingBasis: "tach" as const };
  assert.equal(estimateCharges({ flightType: "dual", aircraft: tach, hobbsDelta: 1.4, tachDelta: 1.2, instructor: cfi, cfiMinutes: 90, scheduledMinutes: 120 }).totalCents, 19800 + 9000);
  const solo = estimateCharges({ flightType: "solo", aircraft: c172, hobbsDelta: 1.0, tachDelta: 0.9, instructor: cfi, cfiMinutes: null, scheduledMinutes: 60 });
  assert.deepEqual(solo.lines.map((l) => l.key), ["aircraft"]);
});

test("ground uses the ground rate and scheduled time; missing rates produce no lines", () => {
  const g = estimateCharges({ flightType: "ground", aircraft: null, hobbsDelta: null, tachDelta: null, instructor: cfi, cfiMinutes: null, scheduledMinutes: 60 });
  assert.equal(g.totalCents, 5000);
  const none = estimateCharges({ flightType: "dual", aircraft: { ...c172, hourlyRateCents: null }, hobbsDelta: 1, tachDelta: 1, instructor: { name: "X", flightRateCents: null, groundRateCents: null }, cfiMinutes: null, scheduledMinutes: 60 });
  assert.equal(none.lines.length, 0);
});

test("dry rate adds fuel; discount subtracts", () => {
  const dry = { ...c172, hourlyRateCents: 12500, fuelBilling: "dry" as const, fuelPriceCentsPerGal: 650 };
  const e = estimateCharges({ flightType: "solo", aircraft: dry, hobbsDelta: 1.2, tachDelta: 1, instructor: null, cfiMinutes: null, scheduledMinutes: 60, fuelGallons: 8.25, discountCents: 1000 });
  assert.deepEqual(e.lines.map((l) => [l.key, l.amountCents]), [["aircraft", 15000], ["fuel", 5395], ["discount", -1000]]);
  assert.equal(e.totalCents, 19395);
  // Wet aircraft ignore gallons.
  assert.equal(estimateCharges({ flightType: "solo", aircraft: c172, hobbsDelta: 1, tachDelta: 1, instructor: null, cfiMinutes: null, scheduledMinutes: 60, fuelGallons: 10 }).lines.length, 1);
});

test("defaults and money helpers", () => {
  assert.equal(defaultCfiMinutes({ flightType: "sim", aircraft: null, hobbsDelta: null, scheduledMinutes: 75, instructor: cfi }), 75);
  assert.equal(money(123450), "$1,234.50");
  assert.equal(money(-1200), "-$12.00");
  assert.equal(parseDollars("$1,200"), 120000);
  assert.equal(parseDollars("165.5"), 16550);
  assert.equal(parseDollars(""), null);
  assert.equal(parseDollars("12.345"), "invalid");
});
