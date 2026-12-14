import test from "node:test";
import assert from "node:assert/strict";
import { parseFaaAirport } from "../src/lib/dispatch/faa-airport";
import { bestRunway } from "../src/lib/weather/crosswind";

const KLSE = [{ icaoId: "KLSE", name: "LA CROSSE/LA CROSSE RGNL ", magdec: "01W", runways: [
  { id: "04/22", dimension: "5199x150" }, { id: "13/31", dimension: "6050x150" }, { id: "18/36", dimension: "8742x150" }, { id: "H1", dimension: "60x60" },
] }];

test("home airport from FAA data: longest runway, west variation negative, tidy name", () => {
  assert.deepEqual(parseFaaAirport(KLSE, "KLSE"), { icao: "KLSE", name: "La Crosse/La Crosse Rgnl", primaryRunwayHeading: 180, magneticVariationDeg: -1 });
  assert.equal(parseFaaAirport([{ icaoId: "KXYZ", magdec: "04E", runways: [{ id: "09L/27R", dimension: "3000x75" }] }], "KXYZ")?.magneticVariationDeg, 4);
  assert.equal(parseFaaAirport([{ icaoId: "KXYZ", runways: [{ id: "09L/27R", dimension: "3000x75" }] }], "KXYZ")?.primaryRunwayHeading, 90);
  assert.equal(parseFaaAirport([{ icaoId: "KHEL", runways: [{ id: "H1", dimension: "50x50" }] }], "KHEL"), null);
  assert.equal(parseFaaAirport([], "KLSE"), null);
  assert.equal(parseFaaAirport({ error: true }, "KLSE"), null);
});

test("best runway uses both ends of a runway (a stored 18 also means 36)", () => {
  assert.equal(bestRunway({ windDirTrue: 360, speedKt: 12, runwayHeadingsMag: [180] })?.label, "36");
  assert.equal(bestRunway({ windDirTrue: 180, speedKt: 12, runwayHeadingsMag: [180] })?.label, "18");
  assert.ok((bestRunway({ windDirTrue: 360, speedKt: 12, runwayHeadingsMag: [180] })?.headwindKt ?? 0) > 0);
});
