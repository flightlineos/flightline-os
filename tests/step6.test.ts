import test from "node:test";
import assert from "node:assert/strict";
import { buildSquawkPath, fitWithin, isOwnSquawkPath, sniffImageType } from "../src/lib/squawks/photos";
import { checkMeter, meterMismatchWarning, parseMeter } from "../src/lib/checkin/meters";
import { busyResources, estimateHours, overlaps } from "../src/lib/student/availability";

const SQ = "0b6f3c1e-2d4a-4c8e-9a1b-5e7f8a9b0c1d";

test("sniffImageType identifies by magic bytes, not by name or claimed type", () => {
  assert.equal(sniffImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))?.ext, "jpg");
  assert.equal(sniffImageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))?.mime, "image/png");
  const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
  assert.equal(sniffImageType(webp)?.ext, "webp");
  assert.equal(sniffImageType(new TextEncoder().encode("<svg onload=alert(1)>")), null);
  assert.equal(sniffImageType(new TextEncoder().encode("GIF89a")), null);
  assert.equal(sniffImageType(new Uint8Array()), null);
  assert.equal(sniffImageType(Uint8Array.from([0xff, 0xd8])), null);
});

test("buildSquawkPath: {location}/{squawk}/{file}, rejects anything that could escape the prefix", () => {
  assert.equal(buildSquawkPath("LOC123", SQ, "jpg", "a1b2c3d4e5f6"), `LOC123/${SQ}/a1b2c3d4e5f6.jpg`);
  assert.throws(() => buildSquawkPath("LOC/../x", SQ, "jpg", "a1b2c3d4e5f6"));
  assert.throws(() => buildSquawkPath("", SQ, "jpg", "a1b2c3d4e5f6"));
  assert.throws(() => buildSquawkPath("LOC", "../etc", "jpg", "a1b2c3d4e5f6"));
  assert.throws(() => buildSquawkPath("LOC", SQ, "jpg", "../../x"));
  assert.throws(() => buildSquawkPath("LOC", SQ.toUpperCase(), "jpg", "a1b2c3d4e5f6"));
});

test("isOwnSquawkPath binds a path to tenant and squawk", () => {
  const p = `LOC123/${SQ}/a1b2c3d4e5f6.jpg`;
  assert.ok(isOwnSquawkPath(p, "LOC123", SQ));
  assert.ok(!isOwnSquawkPath(p, "OTHER", SQ));
  assert.ok(!isOwnSquawkPath(p, "LOC123", "11111111-2222-4333-8444-555555555555"));
  assert.ok(!isOwnSquawkPath(`LOC123/${SQ}/x.exe`, "LOC123", SQ));
  assert.ok(!isOwnSquawkPath(`LOC123/${SQ}/sub/x.jpg`, "LOC123", SQ));
});

test("fitWithin shrinks to the max edge, never upscales, keeps aspect", () => {
  assert.deepEqual(fitWithin(4032, 3024, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(3024, 4032, 1600), { width: 1200, height: 1600 });
  assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(0, 10), { width: 0, height: 0 });
});

test("parseMeter accepts one decimal only", () => {
  assert.equal(parseMeter("1234.5"), 1234.5);
  assert.equal(parseMeter(" 1234,5 "), 1234.5);
  assert.equal(parseMeter("12"), 12);
  assert.equal(parseMeter("12.55"), null);
  assert.equal(parseMeter("-3"), null);
  assert.equal(parseMeter("abc"), null);
  assert.equal(parseMeter(""), null);
});

test("checkMeter: empty, backwards, implausible, ok", () => {
  assert.equal(checkMeter("Hobbs", "", 1000).ok, false);
  const back = checkMeter("Tach", "899.9", 900);
  assert.ok(!back.ok && /lower/.test(back.message));
  const big = checkMeter("Hobbs", "1030.0", 1000);
  assert.ok(!big.ok && /30\.0 hours/.test(big.message));
  const ok = checkMeter("Hobbs", "1001.5", 1000);
  assert.ok(ok.ok && ok.delta === 1.5 && ok.value === 1001.5);
  const same = checkMeter("Hobbs", "1000.0", 1000);
  assert.ok(same.ok && same.delta === 0);
});

test("meterMismatchWarning flags tach > hobbs and tach far below hobbs", () => {
  assert.equal(meterMismatchWarning(1.5, 1.3), null);
  assert.match(meterMismatchWarning(1.0, 1.6) ?? "", /higher/);
  assert.match(meterMismatchWarning(2.0, 0.5) ?? "", /lower/);
  assert.equal(meterMismatchWarning(0, 0), null);
});

test("availability: only overlapping slots mark resources busy; back-to-back is free", () => {
  const H = 3_600_000, t0 = Date.UTC(2026, 11, 1, 15);
  const busy = [
    { aircraftId: "a1", cfiId: "c1", startMs: t0, endMs: t0 + 2 * H },
    { aircraftId: "a2", cfiId: null, startMs: t0 + 5 * H, endMs: t0 + 6 * H },
  ];
  const r = busyResources(busy, t0 + H, t0 + 3 * H);
  assert.deepEqual([...r.aircraft], ["a1"]);
  assert.deepEqual([...r.cfis], ["c1"]);
  assert.equal(busyResources(busy, t0 + 2 * H, t0 + 4 * H).aircraft.size, 0, "starts exactly when the other ends");
  assert.ok(overlaps(0, 10, 9, 20) && !overlaps(0, 10, 10, 20));
  assert.equal(estimateHours(90), 1.5);
  assert.equal(estimateHours(100), 1.7);
});
