import test from "node:test";
import assert from "node:assert/strict";
import { buildAttention, buildTotals, change, inspectionAlert, type FleetCheck, type MoneyEntry } from "../src/lib/dashboard/summary";
import { afterCheckIn, afterPayment, buildDemoDashboard } from "../src/lib/demo/dashboard";
import { allRows } from "../src/lib/supabase/all-rows";

const TZ = "America/Chicago", today = "2027-01-01";
const at = (d: string, h = 18) => Date.parse(`${d}T${String(h).padStart(2, "0")}:00:00Z`);
const entry = (id: string, kind: MoneyEntry["kind"], amountCents: number, d: string, over: Partial<MoneyEntry> = {}): MoneyEntry => ({ id, kind, amountCents, atMs: at(d), lineKey: null, checkinId: null, voidsEntryId: null, externalRef: null, ...over });
const totals = (money: MoneyEntry[], over: Partial<Parameters<typeof buildTotals>[0]> = {}) => buildTotals({ today, timezone: TZ, money, voidedKinds: new Map(), flown: [], firstActivityMs: null, ...over });

test("billed and collected: voids, credits, refunds and disputes come out of the right total", () => {
  const t = totals([
    entry("c1", "charge", 30000, "2026-12-20"), entry("c2", "charge", 10000, "2026-12-20"), entry("p1", "payment", -25000, "2026-12-21"), entry("p2", "payment", -5000, "2026-12-21"),
    entry("v1", "adjustment", -10000, "2026-12-22", { voidsEntryId: "c2" }), entry("v2", "adjustment", 5000, "2026-12-22", { voidsEntryId: "p2" }),
    entry("credit", "adjustment", -2000, "2026-12-22"), entry("disc", "adjustment", -1000, "2026-12-22", { lineKey: "discount" }),
    entry("re", "adjustment", 4000, "2026-12-23", { externalRef: "stripe:re:1" }), entry("dp", "adjustment", 1000, "2026-12-23", { externalRef: "stripe:dp:1" }),
  ]);
  assert.equal(t.billed.now, 27000);
  assert.equal(t.collected.now, 20000);
});

test("voiding something from before the window still uses the right total", () => {
  const t = totals([entry("v", "adjustment", 5000, "2026-12-22", { voidsEntryId: "old" })], { voidedKinds: new Map([["old", "payment"]]) });
  assert.equal(t.billed.now, 0);
  assert.equal(t.collected.now, -5000);
});

test("periods are 30 local days, and weeks end today", () => {
  const t = totals([entry("a", "charge", 1, "2026-12-03"), entry("b", "charge", 10, "2026-12-02"), entry("c", "charge", 100, "2026-11-03"), entry("d", "charge", 1000, "2026-11-02"),
    entry("late", "charge", 10000, "x", { atMs: Date.parse("2027-01-02T05:30:00Z") })]); // 11:30 PM Jan 1 in Chicago
  assert.deepEqual(t.billed, { now: 10001, before: 110 });
  assert.equal(t.weeks.length, 8);
  assert.deepEqual([t.weeks[7].from, t.weeks[7].to, t.weeks[7].billedCents], ["2026-12-26", "2027-01-01", 10000]);
});

test("hours and billing per airplane and instructor; ground lessons aren't flights", () => {
  const t = totals([entry("a", "charge", 16500, "2026-12-20", { lineKey: "aircraft", checkinId: "k1" }), entry("i", "charge", 6500, "2026-12-20", { lineKey: "instructor", checkinId: "k1" })], {
    flown: [{ checkinId: "k1", atMs: at("2026-12-20"), hobbsHours: 1.3, cfiMinutes: 78, aircraftId: "ac", cfiId: "cf" }, { checkinId: "k2", atMs: at("2026-12-20"), hobbsHours: 0, cfiMinutes: 60, aircraftId: null, cfiId: "cf" }],
  });
  assert.deepEqual(t.hours, { now: 1.3, before: 0 });
  assert.equal(t.flights.now, 1);
  assert.deepEqual(t.byAircraft.get("ac"), { hours: 1.3, billedCents: 16500 });
  assert.deepEqual(t.byInstructor.get("cf"), { hours: 2.3, billedCents: 6500 });
});

test("no growth claim until there are 60 days to compare", () => {
  assert.equal(totals([], { firstActivityMs: at("2026-11-20") }).comparable, false);
  assert.equal(totals([], { firstActivityMs: at("2026-11-04") }).comparable, true);
  assert.equal(change({ now: 120, before: 100 }, false), null);
  assert.equal(change({ now: 120, before: 0 }, true), null);
  assert.deepEqual(change({ now: 88, before: 100 }, true), { dir: "down", pct: 12 });
});

const ac = (over: Partial<FleetCheck>): FleetCheck => ({ id: "a", tail: "N1", status: "available", groundedReason: null, hoursTo100: 50, daysToAnnual: 200, daysToElt: null, daysToTransponder: null, ...over });
test("inspections: overdue beats due soon, same limits as the Fleet page", () => {
  assert.equal(inspectionAlert(ac({})), null);
  assert.deepEqual(inspectionAlert(ac({ hoursTo100: 10 })), { tone: "amber", text: "100-hour due in 10.0 hr" });
  assert.deepEqual(inspectionAlert(ac({ hoursTo100: 8, daysToAnnual: -1 })), { tone: "red", text: "Annual overdue by 1 day" });
  assert.equal(inspectionAlert(ac({ daysToAnnual: 31 })), null);
  assert.equal(inspectionAlert(ac({ daysToElt: 1 }))?.text, "ELT due tomorrow");
});

test("attention: urgent first, one line per airplane, empty when all is well", () => {
  const none = { fleet: [ac({})], waiting: [], unbilled: 0, blockedSolos: [], expiringStudents: [] };
  assert.deepEqual(buildAttention(none), []);
  const a = buildAttention({ ...none, waiting: [{ date: "2026-12-31", studentName: "Jo Day" }], fleet: [ac({ hoursTo100: 5 }), ac({ id: "b", tail: "N2", status: "grounded", daysToAnnual: -3 })] });
  assert.deepEqual(a.map((x) => [x.key, x.tone]), [["fleet-b", "red"], ["fleet-a", "amber"], ["waiting", "amber"]]);
  assert.equal(a[2].href, "/dispatch?date=2026-12-31");
});

test("allRows keeps reading past the 1,000-row page", async () => {
  const rows = Array.from({ length: 2300 }, (_, i) => ({ i }));
  const r = await allRows(async (a, b) => ({ data: rows.slice(a, b + 1), error: null }));
  assert.equal(r.data.length, 2300);
  assert.equal((await allRows(async () => ({ data: null, error: { message: "x" } }))).error?.message, "x");
});

test("homepage sample: totals agree with each other at every step", () => {
  const sum = (xs: { billedCents: number }[]) => xs.reduce((n, x) => n + x.billedCents, 0);
  const a = buildDemoDashboard(today, TZ), b = afterCheckIn(a), c = afterPayment(b);
  for (const d of [a, b, c]) {
    assert.equal(d.billed.now, sum(d.fleet) + sum(d.instructors));
    assert.equal(d.owedCents, d.owing.reduce((n, o) => n + o.balanceCents, 0));
    assert.equal(d.hours.now, Math.round(d.fleet.reduce((n, x) => n + x.hours, 0) * 10) / 10);
  }
  assert.equal(b.billed.now - a.billed.now, 38400);
  assert.ok(a.attention.some((x) => x.key === "waiting") && !b.attention.some((x) => x.key === "waiting"));
  assert.equal(c.collected.now - b.collected.now, b.owedCents - c.owedCents);
});
