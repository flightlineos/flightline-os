import test from "node:test";
import assert from "node:assert/strict";
import { durationMs, mergeRanges, parseBusy, resolveTz } from "../src/lib/calendar/ics-parse";
import { buildFeed, eventTitle, type FeedFlight } from "../src/lib/calendar/feed";
import { makeFeedToken, readFeedToken } from "../src/lib/calendar/token";
import { isPrivateAddress, normalizeCalendarUrl } from "../src/lib/calendar/url-policy";

const TZ = "America/Chicago";
const cal = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR"].join("\r\n");
const ev = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
const iso = (ms: number) => new Date(ms).toISOString();
const FROM = Date.parse("2027-01-01T00:00:00Z");
const TO = Date.parse("2027-03-01T00:00:00Z");

test("single events: UTC, TZID, floating, all-day; free and cancelled are skipped", () => {
  const text = cal(
    ev("UID:a", "DTSTART:20270105T150000Z", "DTEND:20270105T160000Z", "SUMMARY:Secret meeting"),
    ev("UID:b", "DTSTART;TZID=America/Chicago:20270106T090000", "DTEND;TZID=America/Chicago:20270106T103000"),
    ev("UID:c", "DTSTART:20270107T090000", "DURATION:PT2H"), // floating → school time zone
    ev("UID:d", "DTSTART;VALUE=DATE:20270108", "DTEND;VALUE=DATE:20270109"),
    ev("UID:e", "DTSTART:20270110T150000Z", "DTEND:20270110T160000Z", "TRANSP:TRANSPARENT"),
    ev("UID:f", "DTSTART:20270111T150000Z", "DTEND:20270111T160000Z", "STATUS:CANCELLED"),
  );
  const r = parseBusy(text, FROM, TO, TZ);
  assert.equal(r.events, 6);
  assert.deepEqual(r.busy.map((b) => [iso(b.startMs), iso(b.endMs)]), [
    ["2027-01-05T15:00:00.000Z", "2027-01-05T16:00:00.000Z"],
    ["2027-01-06T15:00:00.000Z", "2027-01-06T16:30:00.000Z"], // 9:00 CST = 15:00Z
    ["2027-01-07T15:00:00.000Z", "2027-01-07T17:00:00.000Z"],
    ["2027-01-08T06:00:00.000Z", "2027-01-09T06:00:00.000Z"], // all day, school time
  ]);
  assert.ok(!JSON.stringify(r).includes("Secret")); // titles never kept
});

test("folded lines, quoted params and nested alarms parse", () => {
  const text = cal(["BEGIN:VEVENT", "UID:x", 'DTSTART;TZID="America/Chicago":20270112T08', " 0000", "DTEND;TZID=America/Chicago:20270112T090000",
    "BEGIN:VALARM", "TRIGGER:-PT15M", "DTSTART:19990101T000000Z", "END:VALARM", "END:VEVENT"].join("\r\n"));
  assert.deepEqual(parseBusy(text, FROM, TO, TZ).busy.map((b) => iso(b.startMs)), ["2027-01-12T14:00:00.000Z"]);
});

test("weekly repeat with BYDAY, COUNT, EXDATE and a moved occurrence", () => {
  const text = cal(
    ev("UID:w", "DTSTART;TZID=America/Chicago:20270104T180000", "DTEND;TZID=America/Chicago:20270104T200000",
      "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6", "EXDATE;TZID=America/Chicago:20270106T180000"),
    ev("UID:w", "RECURRENCE-ID;TZID=America/Chicago:20270111T180000", "DTSTART;TZID=America/Chicago:20270111T190000", "DTEND;TZID=America/Chicago:20270111T210000"),
  );
  const starts = parseBusy(text, FROM, TO, TZ).busy.map((b) => iso(b.startMs));
  // Mon 4, (Wed 6 excluded), Mon 11 moved to 19:00, Wed 13, Mon 18, Wed 20 — COUNT 6 includes the excluded one.
  assert.deepEqual(starts, ["2027-01-05T00:00:00.000Z", "2027-01-12T01:00:00.000Z", "2027-01-14T00:00:00.000Z", "2027-01-19T00:00:00.000Z", "2027-01-21T00:00:00.000Z"]);
});

test("repeats keep local time across daylight saving and respect UNTIL", () => {
  const text = cal(ev("UID:d", "DTSTART;TZID=America/Chicago:20270312T090000", "DTEND;TZID=America/Chicago:20270312T100000", "RRULE:FREQ=DAILY;UNTIL=20270315T235959Z"));
  const r = parseBusy(text, Date.parse("2027-03-01T00:00:00Z"), Date.parse("2027-04-01T00:00:00Z"), TZ);
  // DST starts Mar 14 2027: 9:00 CST = 15:00Z, then 9:00 CDT = 14:00Z.
  assert.deepEqual(r.busy.map((b) => iso(b.startMs)), ["2027-03-12T15:00:00.000Z", "2027-03-13T15:00:00.000Z", "2027-03-14T14:00:00.000Z", "2027-03-15T14:00:00.000Z"]);
});

test("monthly by weekday (2nd Tuesday, last Friday) and by day of month; old series reach the window", () => {
  const text = cal(
    ev("UID:m1", "DTSTART:20200114T150000Z", "DTEND:20200114T160000Z", "RRULE:FREQ=MONTHLY;BYDAY=2TU"),
    ev("UID:m2", "DTSTART:20270129T150000Z", "DTEND:20270129T160000Z", "RRULE:FREQ=MONTHLY;BYDAY=-1FR"),
    ev("UID:m3", "DTSTART:20270131T150000Z", "DTEND:20270131T160000Z", "RRULE:FREQ=MONTHLY"), // no Feb 31
  );
  const starts = parseBusy(text, FROM, TO, TZ).busy.map((b) => iso(b.startMs).slice(0, 10));
  assert.deepEqual(starts, ["2027-01-12", "2027-01-29", "2027-01-31", "2027-02-09", "2027-02-26"]);
});

test("overlapping busy times merge; durations; time zone names", () => {
  assert.deepEqual(mergeRanges([{ startMs: 5, endMs: 10 }, { startMs: 0, endMs: 6 }, { startMs: 10, endMs: 12 }, { startMs: 20, endMs: 21 }]), [{ startMs: 0, endMs: 12 }, { startMs: 20, endMs: 21 }]);
  assert.equal(durationMs("PT1H30M"), 5_400_000);
  assert.equal(durationMs("P1W"), 7 * 86_400_000);
  assert.equal(durationMs("nope"), null);
  assert.equal(resolveTz("Central Standard Time", "UTC"), "America/Chicago");
  assert.equal(resolveTz("/mozilla.org/20050126_1/America/Denver", "UTC"), "America/Denver");
  assert.equal(resolveTz("Not/AZone", TZ), TZ);
});

test("calendar feed: titles, escaping, folding", () => {
  const f: FeedFlight = { id: "r1", startMs: Date.parse("2027-01-05T15:00:00Z"), endMs: Date.parse("2027-01-05T17:00:00Z"), status: "booked", flightType: "dual", tail: "N172SP", otherName: "Jamie Carter", otherRole: "student", weatherHold: false };
  assert.equal(eventTitle(f), "Lesson · N172SP · Jamie Carter");
  assert.equal(eventTitle({ ...f, otherRole: "instructor", otherName: "Maria Ortiz", weatherHold: true }), "Weather hold: Lesson · N172SP · with Maria Ortiz");
  const ics = buildFeed({ calendarName: "Cedar Ridge, Aviation · FlightLine", schoolName: "Cedar Ridge; Aviation", location: "KLSE", appUrl: "https://flightlineos.com/", flights: [f], nowMs: 0 });
  assert.match(ics, /X-WR-CALNAME:Cedar Ridge\\, Aviation/);
  assert.match(ics, /UID:reservation-r1@flightlineos.com/);
  assert.match(ics, /DTSTART:20270105T150000Z/);
  assert.ok(ics.split("\r\n").every((l) => Buffer.byteLength(l, "utf8") <= 75));
  // The feed can be read back as busy time.
  assert.equal(parseBusy(ics, FROM, TO, TZ).busy.length, 1);
});

test("calendar links: signed, revocable, tamper-proof", () => {
  const S = "s".repeat(40), id = "0b0e7e7a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
  const t = makeFeedToken(id, 2, S);
  assert.deepEqual(readFeedToken(t, S), { personId: id, version: 2 });
  assert.deepEqual(readFeedToken(`${t}.ics`, S), { personId: id, version: 2 });
  assert.equal(readFeedToken(t.replace(".2.", ".3."), S), null);
  assert.equal(readFeedToken(t, "x".repeat(40)), null);
  assert.equal(readFeedToken("nope", S), null);
});

test("outside calendar links: public https only", () => {
  assert.equal(normalizeCalendarUrl("webcal://p01-caldav.icloud.com/published/2/abc")?.toString(), "https://p01-caldav.icloud.com/published/2/abc");
  assert.ok(normalizeCalendarUrl("https://calendar.google.com/calendar/ical/x/private-y/basic.ics"));
  for (const bad of ["http://example.com/a.ics", "ftp://x/y", "https://user:pw@example.com/a", "https://example.com:8443/a", "file:///etc/passwd", "not a url"]) assert.equal(normalizeCalendarUrl(bad), null, bad);
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ["8.8.8.8", "142.250.72.14", "2607:f8b0:4009:80b::200e"]) assert.equal(isPrivateAddress(ip), false, ip);
});
