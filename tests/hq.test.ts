import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeSource, detectSource, encodeSource } from "../src/lib/founder/source";
import { schoolHealth } from "../src/lib/founder/health";

const HOST = "flightlineos.com";

test("lead source: tags beat referrers; ad click ids; known sites; own site keeps the stored source", () => {
  assert.deepEqual(detectSource("?utm_source=Facebook&utm_campaign=WI Clubs", "https://www.google.com/", HOST), { source: "facebook", campaign: "wi-clubs" });
  assert.deepEqual(detectSource("?ref=Reddit_Post", "", HOST), { source: "ref:reddit_post", campaign: null });
  assert.equal(detectSource("?gclid=abc", "https://www.google.com/", HOST)?.source, "google-ads");
  assert.equal(detectSource("?fbclid=abc", "", HOST)?.source, "facebook");
  assert.equal(detectSource("", "https://www.google.co.uk/", HOST)?.source, "google");
  assert.equal(detectSource("", "https://old.reddit.com/r/flying/", HOST)?.source, "reddit");
  assert.equal(detectSource("", "https://l.facebook.com/l.php", HOST)?.source, "facebook");
  assert.equal(detectSource("", "https://t.co/xyz", HOST)?.source, "x");
  assert.equal(detectSource("", "https://chatgpt.com/", HOST)?.source, "chatgpt");
  assert.equal(detectSource("", "https://www.pilotforum.example/thread/1", HOST)?.source, "pilotforum.example");
  assert.equal(detectSource("", "", HOST)?.source, "direct");
  assert.equal(detectSource("", "https://flightlineos.com/demo", HOST), null, "click within our own site");
  assert.equal(detectSource("", "https://www.flightlineos.com/", HOST), null);
  assert.equal(detectSource("", "not a url", HOST)?.source, "direct");
});

test("lead source: cookie round-trip, junk and oversized values are cleaned", () => {
  const s = { source: "facebook", campaign: "wi-clubs" };
  assert.deepEqual(decodeSource(encodeSource(s)), s);
  assert.deepEqual(decodeSource(encodeSource({ source: "direct", campaign: null })), { source: "direct", campaign: null });
  assert.equal(decodeSource("%E0%A4%A"), null, "bad encoding");
  assert.equal(decodeSource(""), null);
  assert.equal(decodeSource(encodeURIComponent("<script>alert(1)</script>"))?.source, "script-alert-1-script");
  assert.ok((decodeSource(encodeURIComponent("x".repeat(500)))?.source.length ?? 0) <= 60);
});

test("school health: four equal parts, labels at 70 and 40", () => {
  const full = schoolHealth({ checkins30: 40, notes30: 40, cardPayments30: 10, studentsFlown30: 20, students: 20 });
  assert.equal(full.score, 100);
  assert.equal(full.label, "Healthy");
  const idle = schoolHealth({ checkins30: 0, notes30: 0, cardPayments30: 0, studentsFlown30: 0, students: 12 });
  assert.equal(idle.score, 0);
  assert.equal(idle.label, "At risk");
  // Schedules and flies, but no lesson notes and no online payments.
  const partial = schoolHealth({ checkins30: 20, notes30: 0, cardPayments30: 0, studentsFlown30: 10, students: 20 });
  assert.deepEqual(partial.parts, { flying: 25, notes: 0, payments: 0, students: 13 });
  assert.equal(partial.label, "At risk", "38: scheduling-only schools are the ones that leave");
  assert.equal(schoolHealth({ checkins30: 20, notes30: 10, cardPayments30: 0, studentsFlown30: 10, students: 20 }).label, "Watch");
  assert.equal(schoolHealth({ checkins30: 5, notes30: 9, cardPayments30: 99, studentsFlown30: 9, students: 0 }).parts.notes, 25, "capped at 25");
});
