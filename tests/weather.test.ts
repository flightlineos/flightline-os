import test from "node:test";
import assert from "node:assert/strict";
import { angleDiff, windComponents } from "../src/lib/weather/crosswind";
import { ceilingFromClouds, parseVisibilitySm } from "../src/lib/weather/units";
import { normalizeMetars, normalizeTafs } from "../src/lib/weather/awc";
import type { Conditions } from "../src/lib/weather/types";

const NOW = 1_800_000_000;
const H = 3600;
const near = (a: number, b: number, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

const clear: Conditions = { wdir: 360, wspd: 8, wgst: null, visibSm: 10, ceilingFt: null, ceilingKnown: true, wx: "" };

test("angleDiff wraps around north", () => {
  assert.equal(angleDiff(350, 10), 20);
  assert.equal(angleDiff(10, 350), 20);
  assert.equal(angleDiff(0, 180), 180);
  assert.equal(angleDiff(90, 90), 0);
});

test("crosswind = speed * sin(|wind - runway|)", () => {
  near(windComponents({ windDirTrue: 270, speedKt: 20, runwayHeadingMag: 360 }).crosswindKt, 20);
  near(windComponents({ windDirTrue: 270, speedKt: 20, runwayHeadingMag: 270 }).crosswindKt, 0);
  near(windComponents({ windDirTrue: 10, speedKt: 20, runwayHeadingMag: 360 }).crosswindKt, 3.47);
  near(windComponents({ windDirTrue: 190, speedKt: 20, runwayHeadingMag: 360 }).crosswindKt, 3.47); // reciprocal side
  assert.ok(windComponents({ windDirTrue: 180, speedKt: 10, runwayHeadingMag: 360 }).headwindKt < 0); // tailwind
});

test("true wind is converted to magnetic (east variation positive)", () => {
  // true 90 with 5E variation = 85 magnetic; runway 90 => 5 deg off
  near(windComponents({ windDirTrue: 90, speedKt: 20, runwayHeadingMag: 90, magneticVariationDeg: 5 }).crosswindKt, 1.74);
});

test("variable wind with speed is worst-case crosswind; calm is zero", () => {
  const v = windComponents({ windDirTrue: "VRB", speedKt: 6, runwayHeadingMag: 90 });
  assert.equal(v.crosswindKt, 6);
  assert.equal(v.assumedWorstCase, true);
  assert.equal(windComponents({ windDirTrue: 0, speedKt: 0, runwayHeadingMag: 90 }).crosswindKt, 0);
});

test("visibility and ceiling parsing", () => {
  assert.equal(parseVisibilitySm("10+"), 10);
  assert.equal(parseVisibilitySm("1 1/2"), 1.5);
  assert.equal(parseVisibilitySm("M1/4"), 0.25);
  assert.equal(parseVisibilitySm(7), 7);
  assert.equal(parseVisibilitySm("garbage"), null);
  assert.deepEqual(ceilingFromClouds([{ cover: "FEW", base: 2000 }, { cover: "BKN", base: 4000 }, { cover: "OVC", base: 6000 }]), { known: true, ceilingFt: 4000 });
  assert.deepEqual(ceilingFromClouds([{ cover: "SCT", base: 1500 }]), { known: true, ceilingFt: null });
  assert.deepEqual(ceilingFromClouds([{ cover: "OVX", base: null }], 200), { known: true, ceilingFt: 200 });
  assert.deepEqual(ceilingFromClouds([]), { known: false, ceilingFt: null });
});

test("normalizeMetars handles AWC JSON quirks (VRB, '10+', string visib)", () => {
  const out = normalizeMetars([
    { icaoId: "KORD", obsTime: NOW, rawOb: "x", wdir: "VRB", wspd: 3, visib: "2", clouds: [{ cover: "BKN", base: 800 }, { cover: "OVC", base: 1500 }] },
    { icaoId: "KDEN", obsTime: NOW, wdir: 280, wspd: 8, visib: "10+", clouds: [{ cover: "FEW", base: 25000 }] },
    { icaoId: "BAD" }, // no obsTime -> skipped
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].cond.wdir, "VRB");
  assert.equal(out[0].cond.ceilingFt, 800);
  assert.equal(out[0].cond.visibSm, 2);
  assert.equal(out[1].cond.visibSm, 10);
  assert.equal(out[1].cond.ceilingFt, null);
  assert.equal(out[1].cond.ceilingKnown, true);
});

test("normalizeTafs: AWC shape -> groups sorted, change codes mapped", () => {
  const t = normalizeTafs([{
    icaoId: "KPVB", validTimeFrom: NOW, validTimeTo: NOW + 24 * H, rawTAF: "TAF...",
    fcsts: [
      { timeFrom: NOW + 6 * H, timeTo: NOW + 12 * H, fcstChange: "PROB", probability: 40, visib: "2", wxString: "TSRA" },
      { timeFrom: NOW, timeTo: NOW + 6 * H, fcstChange: null, wdir: 270, wspd: 10, wgst: 20, visib: "6+", clouds: [{ cover: "BKN", base: 5000 }] },
    ],
  }]);
  assert.equal(t[0].groups[0].fcstChange, null);
  assert.equal(t[0].groups[0].cond.ceilingFt, 5000);
  assert.equal(t[0].groups[0].cond.visibSm, 6);
  assert.equal(t[0].groups[1].fcstChange, "PROB");
  assert.equal(t[0].groups[1].probability, 40);
});

test("clear-sky reports (empty layers + CLR/SKC cover) are a known sky with no ceiling", () => {
  assert.deepEqual(ceilingFromClouds([], null, "CLR"), { known: true, ceilingFt: null });
  assert.deepEqual(ceilingFromClouds([], null, "SKC"), { known: true, ceilingFt: null });
  assert.deepEqual(ceilingFromClouds([], null, null), { known: false, ceilingFt: null });
  assert.deepEqual(ceilingFromClouds([{ cover: "BKN", base: 1200 }], null, "BKN"), { known: true, ceilingFt: 1200 });
});
