import test from "node:test";
import assert from "node:assert/strict";
import { computeTotals, flightLogCsv, NO_PRIOR, prepWindowStart, progress, type FlightEntry } from "../src/lib/training/progress";

const f = (p: Partial<FlightEntry>): FlightEntry => ({
  reservationId: Math.random().toString(36), date: "2026-12-01", flightType: "dual", hobbs: 1.5, instructorHours: 0, tail: "N172SP", makeModel: "Cessna 172S",
  departure: "KMSN", cfiName: "Maria Ortiz", covered: [], workOn: null, xc: 0, night: 0, instrument: 0, nightLandings: 0, toweredLandings: 0,
  nightXc100: false, longSoloXc: false, ...p,
});

test("checkride prep window starts on the 1st, two calendar months back", () => {
  assert.equal(prepWindowStart("2026-12-15"), "2026-10-01");
  assert.equal(prepWindowStart("2027-01-03"), "2026-11-01");
  assert.equal(prepWindowStart("2027-02-28"), "2026-12-01");
});

test("totals: dual vs solo buckets, sim/ground separate, prior time added", () => {
  const entries = [
    f({ hobbs: 1.4, xc: 1.4, night: 0.5, nightLandings: 3, instrument: 0.3, nightXc100: true }),
    f({ flightType: "solo", hobbs: 2.1, xc: 2.1, toweredLandings: 3, longSoloXc: true, cfiName: null }),
    f({ flightType: "dual", hobbs: 1.2, covered: ["Checkride prep"], date: "2026-11-20" }),
    f({ flightType: "dual", hobbs: 1.0, covered: ["Checkride prep"], date: "2026-09-30" }), // outside the window
    f({ flightType: "sim", hobbs: null, instructorHours: 1.5 }),
    f({ flightType: "ground", hobbs: null, instructorHours: 2 }),
    f({ hobbs: null }), // a flight with no Hobbs doesn't count
  ];
  const t = computeTotals(entries, { ...NO_PRIOR, total: 10, dual: 8, solo: 2, nightLandings: 7 }, "2026-12-15");
  assert.equal(t.total, 15.7);
  assert.equal(t.dual, 11.6);
  assert.equal(t.solo, 4.1);
  assert.equal(t.xcDual, 1.4);
  assert.equal(t.soloXc, 2.1);
  assert.equal(t.nightDual, 0.5);
  assert.equal(t.nightLandings, 10);
  assert.equal(t.nightXc, 1);
  assert.equal(t.instrument, 0.3);
  assert.equal(t.checkridePrep, 1.2);
  assert.equal(t.longSoloXc, 1);
  assert.equal(t.toweredLandings, 3);
  assert.equal(t.sim, 1.5);
  assert.equal(t.ground, 2);
  assert.equal(t.flights, 4);
});

test("progress: each requirement capped at 100%, overall is the average", () => {
  const t = computeTotals([], { ...NO_PRIOR, total: 80, dual: 40, solo: 20 }, "2026-12-15");
  const p = progress(t);
  assert.equal(p.items.length, 12);
  assert.equal(p.met, 3);
  assert.equal(p.items.find((i) => i.key === "total")!.pct, 100);
  assert.equal(p.pct, 25); // 3 of 12 at 100%, the rest at 0
  assert.equal(progress(computeTotals([], NO_PRIOR, "2026-12-15")).pct, 0);
});

test("flight log CSV: oldest first, quoted, no formulas", () => {
  const csv = flightLogCsv([
    f({ date: "2026-12-02", covered: ["Steep turns", "Slow flight"], workOn: "=HYPERLINK(\"x\")" }),
    f({ date: "2026-11-30", flightType: "solo", hobbs: 2.0, xc: 2.0, toweredLandings: 3, cfiName: null, longSoloXc: true }),
    f({ flightType: "ground", hobbs: null, instructorHours: 1 }),
    f({ flightType: "sim", hobbs: null, instructorHours: 1.2, tail: null }),
  ]);
  const lines = csv.trim().split("\r\n");
  assert.equal(lines[0].split(",")[0], "Date");
  assert.equal(lines.length, 4); // header + solo + dual + sim (ground skipped)
  assert.match(lines[1], /^2026-11-30,N172SP,Cessna 172S,KMSN,2\.0,,2\.0,2\.0,,,,,3,,Long solo XC$/);
  assert.match(lines[2], /^2026-12-01,,,KMSN,,,,,,,1\.2,/);
  assert.match(lines[3], /"Steep turns, Slow flight\. Work on: =HYPERLINK\(""x""\)"$/);
});
