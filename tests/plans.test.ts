import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE_MAX_AIRCRAFT, PLANS, aircraftRoom, planFor, planForFleet, planKey } from "../src/lib/saas/plans";

test("plans: two tiers, FlightLine $99 for up to 4 airplanes, Pro $249 unlimited", () => {
  assert.equal(BASE_MAX_AIRCRAFT, 4);
  assert.deepEqual(PLANS.starter, { name: "FlightLine", priceMonthly: 99, maxAircraft: 4 });
  assert.deepEqual(PLANS.pro, { name: "FlightLine Pro", priceMonthly: 249, maxAircraft: null });
});

test("plans: stored tiers map to a plan; unknown and legacy tiers count as Pro so no school is ever blocked", () => {
  assert.equal(planKey("starter"), "starter");
  assert.equal(planKey("pro"), "pro");
  assert.equal(planKey("fleet"), "pro");
  assert.equal(planKey(null), "pro");
  assert.equal(planKey("nonsense"), "pro");
  assert.equal(planFor("starter").priceMonthly, 99);
});

test("plans: fleet size picks the plan, and the 5th airplane is the line", () => {
  assert.equal(planForFleet(0), "starter");
  assert.equal(planForFleet(4), "starter");
  assert.equal(planForFleet(5), "pro");
});

test("plans: room left on the plan", () => {
  assert.equal(aircraftRoom("starter", 0), 4);
  assert.equal(aircraftRoom("starter", 3), 1);
  assert.equal(aircraftRoom("starter", 4), 0);
  assert.equal(aircraftRoom("starter", 6), 0);
  assert.equal(aircraftRoom("pro", 50), Infinity);
});
