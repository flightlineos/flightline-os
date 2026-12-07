import test from "node:test";
import assert from "node:assert/strict";
import { angleDiff, windComponents } from "../src/lib/weather/crosswind";
import { ceilingFromClouds, parseVisibilitySm } from "../src/lib/weather/units";
import { normalizeMetars, normalizeTafs } from "../src/lib/weather/awc";
import { resolveTaf } from "../src/lib/weather/taf";
import { evaluateWindow } from "../src/lib/weather/evaluate";
import { resolveMinimums, STAGE_DEFAULTS } from "../src/lib/weather/minimums";
import type { Conditions, Metar, Taf } from "../src/lib/weather/types";

const NOW = 1_800_000_000;
const H = 3600;
const near = (a: number, b: number, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

const clear: Conditions = { wdir: 360, wspd: 8, wgst: null, visibSm: 10, ceilingFt: null, ceilingKnown: true, wx: "" };
const metar = (c: Partial<Conditions>, ageSec = 600): Metar => ({ icao: "KPVB", obsTime: NOW - ageSec, raw: null, cond: { ...clear, ...c } });
const preSolo = resolveMinimums({ stage: "pre_solo", max_wind_kts: null, max_crosswind_kts: null, min_ceiling_ft: null, min_visibility_sm: null });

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

test("resolveMinimums: student values win, stage fills gaps", () => {
  const m = resolveMinimums({ stage: "pre_solo", max_wind_kts: null, max_crosswind_kts: 5, min_ceiling_ft: null, min_visibility_sm: null });
  assert.equal(m.maxCrosswindKts, 5);
  assert.equal(m.minCeilingFt, STAGE_DEFAULTS.pre_solo.minCeilingFt);
  const none = resolveMinimums({ stage: null, max_wind_kts: null, max_crosswind_kts: null, min_ceiling_ft: null, min_visibility_sm: null });
  assert.equal(none.maxWindKts, null);
});

const win = { startSec: NOW + 0.5 * H, endSec: NOW + 2.5 * H, nowSec: NOW, runwayHeadingMag: 360 };

test("METAR: green / yellow / red", () => {
  assert.equal(evaluateWindow({ ...win, minimums: preSolo, metar: metar({}), taf: null }).flag, "green");
  // ceiling 3500 vs min 3000 => marginal
  assert.equal(evaluateWindow({ ...win, minimums: preSolo, metar: metar({ ceilingFt: 3500 }), taf: null }).flag, "yellow");
  // crosswind 7 of 8 => marginal (>=80%)
  assert.equal(evaluateWindow({ ...win, minimums: preSolo, metar: metar({ wdir: 90, wspd: 7 }), taf: null }).flag, "yellow");
  // gust 18 on a 90-degree crosswind => red
  const red = evaluateWindow({ ...win, minimums: preSolo, metar: metar({ wdir: 270, wspd: 12, wgst: 18 }), taf: null });
  assert.equal(red.flag, "red");
  assert.ok(red.reasons.some((r) => r.metric === "crosswind" && r.severity === "red"));
  // visibility 2 < 5 => red
  assert.equal(evaluateWindow({ ...win, minimums: preSolo, metar: metar({ visibSm: 2 }), taf: null }).flag, "red");
  // at exactly the limit is not "exceeds": yellow, not red
  assert.equal(evaluateWindow({ ...win, minimums: preSolo, metar: metar({ wdir: 90, wspd: 8 }), taf: null }).flag, "yellow");
});

test("thunderstorms are red for everyone; VCTS is yellow", () => {
  const big = { maxWindKts: 99, maxCrosswindKts: 99, minCeilingFt: 0, minVisibilitySm: 0 };
  assert.equal(evaluateWindow({ ...win, minimums: big, metar: metar({ wx: "+TSRA" }), taf: null }).flag, "red");
  assert.equal(evaluateWindow({ ...win, minimums: big, metar: metar({ wx: "VCTS" }), taf: null }).flag, "yellow");
});

test("stale METAR (>3h) is ignored; no data => flag null, not green", () => {
  const ev = evaluateWindow({ ...win, minimums: preSolo, metar: metar({ visibSm: 1 }, 4 * H), taf: null });
  assert.equal(ev.flag, null);
  assert.equal(ev.status, "no_data");
});

test("METAR is not used for a flight starting far in the future", () => {
  const ev = evaluateWindow({ ...win, startSec: NOW + 10 * H, endSec: NOW + 12 * H, minimums: preSolo, metar: metar({ visibSm: 1 }), taf: null });
  assert.equal(ev.flag, null);
});

const tafFixture: Taf = {
  icao: "KPVB", issueTime: null, raw: null, validFrom: NOW - H, validTo: NOW + 24 * H,
  groups: [
    { fcstChange: null, probability: null, timeFrom: NOW - H, timeTo: NOW + 6 * H, timeBec: null,
      cond: { wdir: 360, wspd: 8, wgst: null, visibSm: 6, ceilingKnown: true, ceilingFt: null } },
    // TEMPO with terrible visibility: possible, so capped at yellow
    { fcstChange: "TEMPO", probability: null, timeFrom: NOW + 2 * H, timeTo: NOW + 4 * H, timeBec: null, cond: { visibSm: 1 } },
    // FM with a low ceiling: prevailing, so red
    { fcstChange: "FM", probability: null, timeFrom: NOW + 6 * H, timeTo: NOW + 12 * H, timeBec: null,
      cond: { wdir: 360, wspd: 8, wgst: null, visibSm: 6, ceilingKnown: true, ceilingFt: 1000 } },
    // BECMG back to good, transition 12-14h; old (bad) conditions persist until 14h
    { fcstChange: "BECMG", probability: null, timeFrom: NOW + 12 * H, timeTo: NOW + 24 * H, timeBec: NOW + 14 * H,
      cond: { ceilingKnown: true, ceilingFt: null } },
  ],
};

test("TAF resolver: overlay inheritance and BECMG overlap", () => {
  const segs = resolveTaf(tafFixture);
  const tempo = segs.find((s) => s.label === "TEMPO")!;
  assert.equal(tempo.tentative, true);
  assert.equal(tempo.cond.visibSm, 1);
  assert.equal(tempo.cond.wspd, 8); // inherited from prevailing
  const becmg = segs.find((s) => s.label === "BECMG")!;
  assert.equal(becmg.cond.ceilingFt, null); // changed element
  assert.equal(becmg.cond.visibSm, 6); // inherited
  const fm = segs.find((s) => s.label === "FM")!;
  assert.equal(fm.to, NOW + 14 * H); // extended through the BECMG transition
});

test("TAF evaluation: window picks the right periods", () => {
  const f = (s: number, e: number) => evaluateWindow({ ...win, startSec: NOW + s * H, endSec: NOW + e * H, minimums: preSolo, metar: null, taf: tafFixture });
  assert.equal(f(0.5, 1.5).flag, "green");
  const tempo = f(2.5, 3.5);
  assert.equal(tempo.flag, "yellow"); // visibility 1 SM in TEMPO < 5 min, but capped
  assert.ok(tempo.reasons[0].text.startsWith("Possible:"));
  assert.equal(f(7, 8).flag, "red"); // FM ceiling 1000
  assert.equal(f(13, 13.5).flag, "red"); // BECMG transition: old bad conditions still count
  assert.equal(f(15, 16).flag, "green"); // after BECMG completes
});

test("flight beyond TAF validity is no_data; partial coverage is flagged", () => {
  const far = evaluateWindow({ ...win, startSec: NOW + 40 * H, endSec: NOW + 42 * H, minimums: preSolo, metar: null, taf: tafFixture });
  assert.equal(far.flag, null);
  const part = evaluateWindow({ ...win, startSec: NOW + 23 * H, endSec: NOW + 26 * H, minimums: preSolo, metar: null, taf: tafFixture });
  assert.equal(part.status, "partial");
  assert.equal(part.flag, "green");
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
