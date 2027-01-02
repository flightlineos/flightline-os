import { test } from "node:test";
import assert from "node:assert/strict";
import { canLand, homeFor, landingFor, safeNext } from "../src/lib/auth/landing";

test("safeNext blocks open redirects", () => {
  assert.equal(safeNext("/dispatch?date=2026-12-07"), "/dispatch?date=2026-12-07");
  assert.equal(safeNext("//evil.com"), null);
  assert.equal(safeNext("https://evil.com"), null);
  assert.equal(safeNext("/\\evil.com"), null);
  assert.equal(safeNext(undefined), null);
});

test("homeFor sends students and staff to their dashboards", () => {
  assert.equal(homeFor("student"), "/student");
  assert.equal(homeFor("admin"), "/dashboard");
  for (const r of ["dispatcher", "cfi"] as const) assert.equal(homeFor(r), "/dispatch");
});

test("landingFor never lands a role on a page it can't use", () => {
  assert.equal(landingFor("student", "/dispatch"), "/student");
  assert.equal(landingFor("student", "/squawks"), "/squawks");
  assert.equal(landingFor("student", "/account/password"), "/account/password");
  assert.equal(landingFor("dispatcher", "/student"), "/dispatch");
  assert.equal(landingFor("cfi", "/team"), "/dispatch");
  assert.equal(landingFor("admin", "/team"), "/team");
  assert.equal(landingFor("admin", "/connect"), "/dashboard");
  assert.equal(landingFor("admin", "/api/auth/logout"), "/dashboard");
  assert.equal(landingFor("admin", "//evil.com"), "/dashboard");
  assert.equal(landingFor("admin", "/dispatch"), "/dispatch");
  for (const r of ["dispatcher", "cfi"] as const) assert.equal(landingFor(r, "/dashboard"), "/dispatch");
  assert.equal(landingFor("student", "/dashboard"), "/student");
  assert.equal(canLand("student", "/my-flightsX"), false);
});
