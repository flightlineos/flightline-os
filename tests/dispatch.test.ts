import test from "node:test";
import assert from "node:assert/strict";
import { addDays, fmtHourLabel, gridRange, isDateStr, localParts, todayInTz, zonedToUtcMs } from "../src/lib/dispatch/time";
import { blockGeometry, buildColumns, nowLineTop, offsetToMs, reservationTone } from "../src/lib/dispatch/grid";
import { flightCategory, summarizeMetar, windText } from "../src/lib/weather/category";
import type { AircraftLite, PersonLite, ReservationLite } from "../src/lib/dispatch/types";
import type { Metar } from "../src/lib/weather/types";

const CHI = "America/Chicago";
const iso = (ms: number) => new Date(ms).toISOString();
const H = 3_600_000;

test("zonedToUtcMs handles CST, CDT and the DST change days", () => {
  assert.equal(iso(zonedToUtcMs("2026-11-22", 6, 0, CHI)), "2026-11-22T12:00:00.000Z"); // CST (UTC-6)
  assert.equal(iso(zonedToUtcMs("2026-07-01", 6, 0, CHI)), "2026-07-01T11:00:00.000Z"); // CDT (UTC-5)
  assert.equal(iso(zonedToUtcMs("2026-11-01", 6, 0, CHI)), "2026-11-01T12:00:00.000Z"); // fall-back day, after 2am
  assert.equal(iso(zonedToUtcMs("2026-03-08", 6, 0, CHI)), "2026-03-08T11:00:00.000Z"); // spring-forward day
  assert.equal(iso(zonedToUtcMs("2026-11-22", 12, 0, "UTC")), "2026-11-22T12:00:00.000Z");
});

test("local parts round-trip and date helpers", () => {
  const ms = zonedToUtcMs("2026-11-22", 14, 45, CHI);
  assert.deepEqual(localParts(ms, CHI), { date: "2026-11-22", time: "14:45" });
  assert.equal(todayInTz(CHI, Date.parse("2026-11-23T04:00:00Z")), "2026-11-22"); // still evening in Chicago
  assert.equal(todayInTz(CHI, Date.parse("2026-11-23T07:00:00Z")), "2026-11-23");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(isDateStr("2026-11-22"), true);
  assert.equal(isDateStr("2026-13-40"), false);
  assert.equal(isDateStr("nov 22"), false);
  assert.equal(fmtHourLabel(6), "6 AM");
  assert.equal(fmtHourLabel(12), "12 PM");
  assert.equal(fmtHourLabel(0), "12 AM");
  assert.equal(fmtHourLabel(21), "9 PM");
});

test("grid range is 16 hours even on DST change days", () => {
  for (const d of ["2026-11-22", "2026-11-01", "2026-03-08"]) {
    const r = gridRange(d, CHI, 6, 22);
    assert.equal((r.endMs - r.startMs) / H, 16, d);
  }
});

const base: ReservationLite = {
  id: "r1", flightType: "dual", status: "booked", aircraftId: "a1", cfiId: "c1", studentId: "s1", studentName: "Sam", cfiName: "Cal",
  tail: "N1", departureAirportId: null, icao: "KPVB", startMs: 0, endMs: 0, estimatedTachHours: 1.5, soloSupervision: false, notes: null,
  weatherFlag: "green", weatherHold: false, weatherStatus: "evaluated", weatherStale: false, weatherEvaluatedAt: null, weatherReasons: [], weatherNotes: [],
};

test("reservation tone: gray for missing/partial-green data, colors for known problems", () => {
  assert.equal(reservationTone({ ...base }).tone, "green");
  assert.equal(reservationTone({ ...base, weatherFlag: "yellow" }).tone, "yellow");
  assert.equal(reservationTone({ ...base, weatherFlag: "red" }).tone, "red");
  assert.equal(reservationTone({ ...base, weatherStatus: null }).tone, "gray"); // never evaluated: NOT green
  assert.equal(reservationTone({ ...base, weatherStatus: "no_data" }).tone, "gray");
  const pg = reservationTone({ ...base, weatherStatus: "partial" });
  assert.equal(pg.tone, "gray");
  assert.equal(pg.partial, true);
  const pr = reservationTone({ ...base, weatherStatus: "partial", weatherFlag: "red" });
  assert.equal(pr.tone, "red"); // a known problem is never hidden behind gray
  assert.equal(pr.partial, true);
  assert.equal(reservationTone({ ...base, aircraftId: null }).tone, "na");
  assert.equal(reservationTone({ ...base, status: "checked_in", weatherFlag: "red" }).tone, "done");
});

test("block geometry: positions, clipping, minimum height", () => {
  const g0 = 1_000_000 * H; // arbitrary
  const g1 = g0 + 16 * H;
  const a = blockGeometry(g0 + 2 * H, g0 + 3.5 * H, g0, g1)!;
  assert.equal(a.top, 128);
  assert.equal(a.height, 96);
  assert.equal(a.clippedTop, false);
  const clipped = blockGeometry(g0 - 1 * H, g0 + 1 * H, g0, g1)!;
  assert.equal(clipped.top, 0);
  assert.equal(clipped.height, 64);
  assert.equal(clipped.clippedTop, true);
  assert.equal(blockGeometry(g1 + H, g1 + 2 * H, g0, g1), null);
  assert.equal(blockGeometry(g0 - 2 * H, g0, g0, g1), null);
  assert.equal(blockGeometry(g0 + H, g0 + H + 60_000, g0, g1)!.height, 30); // 1-minute block still tappable
});

test("tap-to-book snaps to 15 minutes", () => {
  const g0 = Date.parse("2026-11-22T12:00:00Z");
  assert.equal(iso(offsetToMs(100, g0)), "2026-11-22T13:30:00.000Z"); // 93.75 min -> 90
  assert.equal(iso(offsetToMs(0, g0)), "2026-11-22T12:00:00.000Z");
  assert.equal(iso(offsetToMs(-20, g0)), "2026-11-22T12:00:00.000Z");
  assert.equal(nowLineTop(g0 + 2 * H, g0, g0 + 16 * H), 128);
  assert.equal(nowLineTop(g0 - 1, g0, g0 + 16 * H), null);
});

test("columns: aircraft then CFIs, dual flights appear in both, inactive CFIs only when needed", () => {
  const g0 = Date.parse("2026-11-22T12:00:00Z");
  const aircraft: AircraftLite[] = [
    { id: "a2", tail: "N2", makeModel: "C172", status: "grounded", groundedReason: "100-hour due", isForHire: true, currentHobbs: 1200, currentTach: 1100, daysToAnnual: null, daysToElt: null, daysToTransponder: null, hoursTo100: 0 },
    { id: "a1", tail: "N1", makeModel: "C172S", status: "available", groundedReason: null, isForHire: true, currentHobbs: 1500, currentTach: 1400, daysToAnnual: null, daysToElt: null, daysToTransponder: null, hoursTo100: 12.34 },
  ];
  const cfis: PersonLite[] = [
    { id: "c1", name: "Cal CFI", active: true }, { id: "c2", name: "Old CFI", active: false }, { id: "c3", name: "Gone CFI", active: false },
  ];
  const res: ReservationLite[] = [
    { ...base, id: "d", startMs: g0 + 2 * H, endMs: g0 + 4 * H },
    { ...base, id: "g", flightType: "ground", aircraftId: null, tail: null, cfiId: "c2", startMs: g0 + 5 * H, endMs: g0 + 6 * H },
    { ...base, id: "out", startMs: g0 + 20 * H, endMs: g0 + 21 * H }, // outside the 16h window
  ];
  const cols = buildColumns({ aircraft, cfis, reservations: res, gridStartMs: g0, gridEndMs: g0 + 16 * H });
  assert.deepEqual(cols.map((c) => c.label), ["N1", "N2", "Cal CFI", "Old CFI"]);
  const n1 = cols[0], n2 = cols[1], cal = cols[2], old = cols[3];
  assert.equal(n1.blocks.length, 1);
  assert.equal(cal.blocks.length, 1);
  assert.equal(n1.blocks[0].reservation.id, "d");
  assert.equal(cal.blocks[0].reservation.id, "d"); // same reservation in both columns
  assert.equal(n1.sublabel, "C172S · 12.3 h to 100-hr");
  assert.equal(n2.unavailable, true);
  assert.equal(n2.unavailableReason, "100-hour due");
  assert.equal(old.blocks[0].reservation.id, "g");
  assert.equal(cols.some((c) => c.label === "Gone CFI"), false);
});

test("flight categories", () => {
  assert.equal(flightCategory(10, null), "VFR");
  assert.equal(flightCategory(10, 3001), "VFR");
  assert.equal(flightCategory(10, 3000), "MVFR");
  assert.equal(flightCategory(5, null), "MVFR");
  assert.equal(flightCategory(6, null), "VFR");
  assert.equal(flightCategory(2, 5000), "IFR");
  assert.equal(flightCategory(10, 900), "IFR");
  assert.equal(flightCategory(0.5, null), "LIFR");
  assert.equal(flightCategory(10, 400), "LIFR");
  assert.equal(flightCategory(null, null), "UNKNOWN");
});

test("metar summary", () => {
  assert.equal(windText({ wdir: 270, wspd: 12, wgst: 18 }), "270 @ 12 G18");
  assert.equal(windText({ wdir: 360, wspd: 0, wgst: null }), "Calm");
  assert.equal(windText({ wdir: "VRB", wspd: 4, wgst: null }), "VRB @ 4");
  assert.equal(windText({ wdir: 5, wspd: 8, wgst: null }), "005 @ 8");
  const m: Metar = { icao: "KPVB", obsTime: 1000, raw: null, cond: { wdir: 270, wspd: 12, wgst: null, visibSm: 10, ceilingFt: 4500, ceilingKnown: true, wx: "" } };
  const s = summarizeMetar(m, 1000 + 12 * 60, { runwayHeadings: [180, 360, 90, 270], magneticVariationDeg: 0 });
  assert.equal(s.category, "VFR");
  assert.equal(s.ageMinutes, 12);
  assert.equal(s.visibility, "10 SM");
  assert.equal(s.ceiling, "4,500 ft");
  assert.equal(s.runway!.label, "27");
  assert.equal(s.runway!.crosswindKt, 0);
  assert.equal(s.runway!.headwindKt, 12);
  const clear = summarizeMetar({ ...m, cond: { ...m.cond, ceilingFt: null } }, 1000, { runwayHeadings: [], magneticVariationDeg: 0 });
  assert.equal(clear.ceiling, "Unlimited");
  assert.equal(clear.runway, null);
});

test("demo schedule: deterministic per date, no double-booked aircraft/CFIs, grounded tail unused", async () => {
  const { buildDemoDispatchData } = await import("../src/lib/demo/schedule");
  const tz = "America/Chicago";
  const now = Date.parse("2026-12-07T18:00:00Z");
  const a = buildDemoDispatchData("2026-12-07", tz, now);
  const b = buildDemoDispatchData("2026-12-07", tz, now);
  const c = buildDemoDispatchData("2026-12-08", tz, now);
  assert.deepEqual(a.reservations.map((r) => [r.startMs, r.studentName]), b.reservations.map((r) => [r.startMs, r.studentName]));
  assert.notDeepEqual(a.reservations.map((r) => r.startMs), c.reservations.map((r) => r.startMs));
  assert.ok(a.reservations.length >= 6);
  assert.equal(a.isToday, true);
  assert.equal(c.isToday, false);
  for (const day of [a, c]) {
    for (const key of ["aircraftId", "cfiId", "studentId"] as const) {
      const byRes = new Map<string, [number, number][]>();
      for (const r of day.reservations) {
        const k = r[key];
        if (!k) continue;
        for (const [s, e] of byRes.get(k) ?? []) assert.ok(r.startMs >= e || r.endMs <= s, `${key} ${k} double-booked`);
        byRes.set(k, [...(byRes.get(k) ?? []), [r.startMs, r.endMs]]);
      }
    }
    assert.ok(day.reservations.every((r) => r.aircraftId !== "ac-940da"));
    assert.ok(day.reservations.every((r) => r.startMs >= day.gridStartMs && r.endMs <= day.gridEndMs));
  }
  assert.ok(a.reservations.filter((r) => r.endMs <= now).every((r) => r.status === "checked_in"));
});
