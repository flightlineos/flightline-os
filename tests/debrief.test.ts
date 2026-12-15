import test from "node:test";
import assert from "node:assert/strict";
import { cleanCovered, debriefPush, hasContent } from "../src/lib/training/debrief";

test("covered items: trimmed, de-duplicated, capped", () => {
  assert.deepEqual(cleanCovered(["  Steep   turns ", "steep turns", "", 5, "Slow flight"]), ["Steep turns", "Slow flight"]);
  assert.equal(cleanCovered(Array.from({ length: 50 }, (_, i) => `Item ${i}`)).length, 30);
  assert.equal(cleanCovered(["x".repeat(100)])[0].length, 60);
  assert.deepEqual(cleanCovered("nope"), []);
});

test("something to send", () => {
  assert.equal(hasContent({ covered: [], wentWell: " ", workOn: null, nextUp: null }), false);
  assert.equal(hasContent({ covered: [], wentWell: null, workOn: null, nextUp: "Stalls" }), true);
});

test("lesson notes notification", () => {
  const p = debriefPush({ reservationId: "r1", cfiName: "Maria Ortiz", covered: ["Steep turns", "Slow flight", "Power-off stalls", "Pattern work"], workOn: "Altitude in steep turns", nextUp: "Power-on stalls" });
  assert.equal(p.title, "Lesson notes from Maria");
  assert.equal(p.body, "Covered: Steep turns, Slow flight, Power-off stalls… · Work on: Altitude in steep turns");
  assert.equal(p.url, "/#last-lesson");
  assert.equal(p.tag, "debrief-r1");
  assert.equal(debriefPush({ reservationId: "r2", cfiName: null, covered: [], workOn: null, nextUp: "XC planning" }).body, "Next: XC planning");
  assert.ok(debriefPush({ reservationId: "r3", cfiName: "A", covered: [], workOn: "w".repeat(300), nextUp: null }).body.length <= 140);
});
