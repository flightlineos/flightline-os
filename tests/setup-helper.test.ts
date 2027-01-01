import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HELPER_INSTRUCTIONS, cleanMessages, describeSnapshot, isHelperLink, setupIssues } from "../src/lib/setup/helper/knowledge";
import { PLANS } from "../src/lib/saas/plans";

const plane = (tail: string, o = {}) => ({ tail, forHire: true, hasRate: true, hasAnnual: true, ...o });

test("issues name the airplane, skip airplanes not for hire, and group long lists", () => {
  const s = { steps: [], instructorsWithoutRate: 2, aircraft: [plane("N1", { hasRate: false }), plane("N2", { forHire: false, hasRate: false }), plane("N3")] };
  assert.deepEqual(setupIssues(s).map((i) => i.title), ["N1 has no hourly rate", "2 instructors have no flight rate"]);
  const many = { steps: [], instructorsWithoutRate: 0, aircraft: ["A", "B", "C", "D"].map((t) => plane(t, { hasAnnual: false })) };
  assert.deepEqual(setupIssues(many).map((i) => i.title), ["4 airplanes have no annual date"]);
  assert.match(describeSnapshot(many), /Airplanes: A, B, C, D/);
});

test("answers can link only to our own pages", () => {
  for (const ok of ["/billing", "/billing#rates", "/team"]) assert.equal(isHelperLink(ok), true, ok);
  for (const bad of ["https://evil.example", "//evil.example", "javascript:alert(1)", "/hq", "/billing?x=1", "/billing/../hq", "/api/x"]) assert.equal(isHelperLink(bad), false, bad);
});

test("only a real conversation ending in a question is accepted", () => {
  const u = { role: "user", content: "hi" }, a = { role: "assistant", content: "yo" };
  assert.equal(cleanMessages([u, a, u])?.length, 3);
  for (const bad of [null, [], [a], [u, a], [u, u, u], [{ role: "system", content: "x" }], [{ role: "user", content: "  " }], [{ role: "user", content: "x".repeat(1001) }], [null]]) assert.equal(cleanMessages(bad), null);
  const long = cleanMessages([...Array.from({ length: 20 }, () => [u, a]).flat(), u])!;
  assert.equal(long.length, 11);
  assert.equal(long[0].role, "user");
});

test("the prices it quotes match the real plans", () => {
  assert.ok(HELPER_INSTRUCTIONS.includes(`$${PLANS.starter.priceMonthly} a month`) && HELPER_INSTRUCTIONS.includes(`$${PLANS.pro.priceMonthly} a month`));
  assert.ok(HELPER_INSTRUCTIONS.includes(`up to ${PLANS.starter.maxAircraft} airplanes`));
});

test("it knows the refund guarantee on the homepage, and that there are no text messages", () => {
  const home = readFileSync(new URL("../src/components/LandingPage.tsx", import.meta.url), "utf8");
  assert.ok(home.includes("within 30 days of the charge") && HELPER_INSTRUCTIONS.includes("within 30 days of that charge"));
  assert.ok(HELPER_INSTRUCTIONS.includes("does not send text messages"));
});
