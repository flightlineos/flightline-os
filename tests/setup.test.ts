import test from "node:test";
import assert from "node:assert/strict";
import { buildSetupSteps, type SetupCounts } from "../src/lib/setup/steps";

const empty: SetupCounts = { aircraft: 0, aircraftWithoutRate: 0, instructorsWithoutRate: 0, students: 0, instructors: 0, paymentsEnabled: false, reservations: 0 };
const doneKeys = (c: SetupCounts) => buildSetupSteps(c).filter((s) => s.done).map((s) => s.key);

test("a brand-new school has nothing done (rates aren't 'done' with no aircraft)", () => {
  assert.deepEqual(doneKeys(empty), []);
});

test("each step ticks off from real data", () => {
  assert.deepEqual(doneKeys({ ...empty, aircraft: 2, aircraftWithoutRate: 1 }), ["aircraft"]);
  assert.deepEqual(doneKeys({ ...empty, aircraft: 2 }), ["aircraft", "rates"]);
  assert.deepEqual(doneKeys({ ...empty, aircraft: 2, instructorsWithoutRate: 1 }), ["aircraft"]);
  assert.deepEqual(doneKeys({ ...empty, instructors: 2 }), []); // instructors alone: no students yet
  assert.deepEqual(doneKeys({ ...empty, students: 1, paymentsEnabled: true, reservations: 1 }), ["people", "payments", "first-flight"]);
  assert.equal(doneKeys({ aircraft: 3, aircraftWithoutRate: 0, instructorsWithoutRate: 0, students: 12, instructors: 2, paymentsEnabled: true, reservations: 4 }).length, 5);
});

test("details say what's missing", () => {
  const rates = buildSetupSteps({ ...empty, aircraft: 2, aircraftWithoutRate: 1, instructorsWithoutRate: 2 }).find((s) => s.key === "rates")!;
  assert.equal(rates.detail, "3 airplanes or instructors still need a rate");
  const people = buildSetupSteps({ ...empty, students: 1, instructors: 2 }).find((s) => s.key === "people")!;
  assert.equal(people.detail, "1 student, 2 instructors");
});
