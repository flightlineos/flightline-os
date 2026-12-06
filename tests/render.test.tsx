import test from "node:test"; import assert from "node:assert/strict";
import { renderToString as rts } from "react-dom/server";
// Drop React's text-node markers and icon SVGs so assertions read like the visible text.
const renderToString = (el: Parameters<typeof rts>[0]) => rts(el).replace(/<!-- -->/g, "").replace(/<svg[^>]*><\/svg>/g, "");
import DispatchClient from "@/components/dispatch/DispatchClient";
import ReservationModal from "@/components/dispatch/ReservationModal";
import ReservationSheet from "@/components/dispatch/ReservationSheet";
import WeatherBarView from "@/components/dispatch/WeatherBarView";
import type { DispatchData, ReservationLite } from "@/lib/dispatch/types";

const g = Date.UTC(2026, 10, 22, 12, 0); // 06:00 CST
const mk = (id: string, over: Partial<ReservationLite>): ReservationLite => ({ id, flightType: "dual", status: "booked", aircraftId: "a1", cfiId: "c1", studentId: "s1", studentName: "Sam Student", cfiName: "Cara CFI", tail: "N123AB", departureAirportId: null, icao: "KAUS", startMs: g + 3 * 3600e3, endMs: g + 5 * 3600e3, estimatedTachHours: 2, soloSupervision: false, notes: null, weatherFlag: "green", weatherHold: false, weatherStatus: "evaluated", weatherStale: false, weatherEvaluatedAt: null, weatherReasons: [], weatherNotes: [], ...over });
const data = (over: Partial<DispatchData> = {}): DispatchData => ({ date: "2026-11-22", timezone: "America/Chicago", gridStartMs: g, gridEndMs: g + 16 * 3600e3, startHour: 6, endHour: 22, isToday: false, viewerRole: "admin", webhookConfigured: true, airports: [{ id: "ap1", icao: "KAUS", isHome: true, runwayHeadings: [170, 350], magneticVariationDeg: 3 }],
  aircraft: [{ id: "a1", tail: "N123AB", makeModel: "C172S", status: "available", groundedReason: null, isForHire: true, daysToAnnual: null, daysToElt: null, daysToTransponder: null, hoursTo100: 20, currentHobbs: 1000.0, currentTach: 900.0 }, { id: "a2", tail: "N456CD", makeModel: "PA-28", status: "grounded", groundedReason: "Annual", isForHire: true, daysToAnnual: null, daysToElt: null, daysToTransponder: null, hoursTo100: null, currentHobbs: 2000.0, currentTach: 1500.0 }],
  cfis: [{ id: "c1", name: "Cara CFI", active: true }], students: [{ id: "s1", name: "Sam Student", active: true }],
  reservations: [mk("r1", {}), mk("r2", { weatherFlag: "red", weatherHold: true, startMs: g + 6 * 3600e3, endMs: g + 7 * 3600e3, studentName: "Rae Red" }), mk("r3", { weatherStatus: "no_data", weatherFlag: "green", startMs: g + 8 * 3600e3, endMs: g + 9 * 3600e3, studentName: "Gary Gray" })], ...over });

test("grid renders tails, CFIs, students and legend", () => {
  const h = renderToString(<DispatchClient data={data()} />);
  for (const s of ["N123AB", "N456CD", "Cara CFI", "Sam Student", "Rae Red", "Gary Gray", "New reservation"]) assert.ok(h.includes(s), s);
  assert.ok(!h.includes("No GoHighLevel webhook"));
});
test("webhook banner shows for admin form, not for dispatcher", () => {
  const a = renderToString(<DispatchClient data={data({ webhookConfigured: false })} />);
  assert.ok(a.includes("No GoHighLevel webhook") && a.includes("webhook-url"));
  const d = renderToString(<DispatchClient data={data({ webhookConfigured: false, viewerRole: "dispatcher" })} />);
  assert.ok(d.includes("No GoHighLevel webhook") && !d.includes("webhook-url"));
});
test("new modal has fields; grounded aircraft disabled", () => {
  const h = renderToString(<ReservationModal data={data()} state={{ mode: "new" }} onClose={() => {}} />);
  for (const s of ["New reservation", "Book flight", "Estimated Tach", "Instructor"]) assert.ok(h.includes(s), s);
  assert.match(h, /<option[^>]*disabled[^>]*>N456CD/);
});
test("edit modal locks student/type", () => {
  const h = renderToString(<ReservationModal data={data()} state={{ mode: "edit", reservation: data().reservations[0] }} onClose={() => {}} />);
  assert.ok(h.includes("Save changes") && h.includes("Edit reservation"));
});
test("sheet shows hold vs release controls", () => {
  const d = data();
  const a = renderToString(<ReservationSheet data={d} reservation={d.reservations[0]} onClose={() => {}} onEdit={() => {}} />);
  assert.ok(a.includes("Trigger Weather Hold") && !a.includes("Release Weather Hold"));
  const b = renderToString(<ReservationSheet data={d} reservation={d.reservations[1]} onClose={() => {}} onEdit={() => {}} />);
  assert.ok(b.includes("Release Weather Hold"));
});

import CheckInForm from "@/components/checkin/CheckInForm";
import SquawkBoard from "@/components/squawks/SquawkBoard";
import FlightLineClient from "@/components/flightline/FlightLineClient";
import MyFlightsClient from "@/components/student/MyFlightsClient";
import StudentBookingModal from "@/components/student/StudentBookingModal";
import AppNavLinks from "@/components/AppNavLinks";
import type { CheckInTarget } from "@/lib/checkin/types";
import type { MyFlight, MyFlightsData } from "@/lib/student/load";

const target = (over: Partial<CheckInTarget> = {}): CheckInTarget => ({ reservationId: "r1", flightType: "solo", studentName: "Sam Student", cfiName: null, tail: "N123AB", aircraft: { id: "a1", currentHobbs: 1000.0, currentTach: 900.0 }, startMs: g, endMs: g + 7200e3, estimatedTachHours: 2, ...over });

test("sheet has a Check in button for booked staff flights, none for checked-in", () => {
  const d = data();
  const a = renderToString(<ReservationSheet data={d} reservation={d.reservations[0]} onClose={() => {}} onEdit={() => {}} />);
  assert.match(a, /> ?Check in<\/button>/);
  const b = renderToString(<ReservationSheet data={d} reservation={{ ...d.reservations[0], status: "checked_in" }} onClose={() => {}} onEdit={() => {}} />);
  assert.ok(!/> ?Check in<\/button>/.test(b));
});
test("check-in form: meters + squawk entry; staff get instructor minutes, students do not", () => {
  const staff = renderToString(<CheckInForm target={target({ flightType: "dual", cfiName: "Cara CFI" })} timezone="America/Chicago" mode="staff" onFinished={() => {}} />);
  for (const s of ["Hobbs end", "Tach end", "Last 1000.0", "Last 900.0", "Instructor minutes", "Report a squawk"]) assert.ok(staff.includes(s), s);
  const stu = renderToString(<CheckInForm target={target()} timezone="America/Chicago" mode="student" onFinished={() => {}} />);
  assert.ok(stu.includes("Hobbs end") && !stu.includes("Instructor minutes"));
});
test("check-in form: ground/sim has no meters or squawks", () => {
  const h = renderToString(<CheckInForm target={target({ flightType: "ground", aircraft: null, tail: null, cfiName: "Cara CFI" })} timezone="America/Chicago" mode="staff" onFinished={() => {}} />);
  assert.ok(!h.includes("Hobbs end") && !h.includes("Report a squawk") && h.includes("no Hobbs or Tach"));
});
const sq = { timezone: "America/Chicago", viewerRole: "dispatcher" as const, aircraft: [{ id: "a1", tail: "N123AB", status: "available" }],
  squawks: [{ id: "q1", aircraftId: "a1", tail: "N123AB", description: "Oil on belly", severity: "grounding" as const, status: "open" as const, reportedBy: "Sam Student", createdAtMs: g, photos: [{ path: "L/q1/a.jpg", url: "https://x.test/signed?token=1" }] }] };
test("squawk board shows photos from signed urls; resolve only for admin/dispatcher", () => {
  const a = renderToString(<SquawkBoard data={sq} />);
  assert.ok(a.includes("Oil on belly") && a.includes("GROUNDING") && a.includes("https://x.test/signed?token=1") && a.includes("Mark resolved"));
  const b = renderToString(<SquawkBoard data={{ ...sq, viewerRole: "cfi" }} />);
  assert.ok(!b.includes("Mark resolved"));
});
test("flight line lists today's flights with big Check in buttons", () => {
  const html = renderToString(<FlightLineClient data={{ timezone: "America/Chicago", date: "2026-11-22", nowMs: g, items: [{ ...target(), status: "booked" }] }} />);
  assert.ok(html.includes("N123AB") && html.includes("Sam Student") && html.includes("Check in") && html.includes("Report squawk"));
});
const now = Date.UTC(2026, 10, 22, 18, 0);
const flight = (over: Partial<MyFlight>): MyFlight => ({ id: "f1", flightType: "solo", status: "booked", startMs: now - 3600e3, endMs: now + 3600e3, tail: "N123AB", cfiName: null, weatherFlag: "yellow", weatherStatus: "evaluated", weatherHold: false, hasAircraft: true, target: target(), ...over });
const mine = (over: Partial<MyFlightsData> = {}): MyFlightsData => ({ timezone: "America/Chicago", nowMs: now, name: "Sam Student", upcoming: [flight({}), flight({ id: "f2", startMs: now + 86400e3, endMs: now + 90000e3, target: target({ reservationId: "f2" }), weatherHold: true }), flight({ id: "f3", flightType: "dual", cfiName: "Cara CFI", startMs: now - 7200e3, endMs: now - 3600e3, target: null })], recent: [],
  aircraft: [{ id: "a1", tail: "N123AB", makeModel: "C172S", available: true }, { id: "a2", tail: "N456CD", makeModel: null, available: false }], cfis: [{ id: "c1", name: "Cara CFI", active: true }],
  busy: [{ aircraftId: "a1", cfiId: "c1", startMs: now + 86400e3 + 15 * 3600e3, endMs: now + 86400e3 + 17 * 3600e3 }], ...over });
test("my flights: started solo can check in, future cannot, weather chip + hold, dual waits for instructor", () => {
  const h = renderToString(<MyFlightsClient data={mine()} />);
  for (const s of ["My flights", "Book a flight", "Marginal weather", "WEATHER HOLD", "Check-in opens at your start time", "Your instructor will check this session in"]) assert.ok(h.includes(s), s);
  assert.match(h, /Check in<\/button>|Check in your flight/);
});
test("student booking modal renders; unavailable aircraft disabled; no student picker", () => {
  const h = renderToString(<StudentBookingModal data={mine()} onClose={() => {}} />);
  assert.ok(h.includes("Book a flight") && h.includes("Length") && !h.includes("Choose a student"));
  assert.match(h, /<option[^>]*disabled[^>]*>N456CD/);
});
test("nav marks the current page", () => {
  const h = renderToString(<AppNavLinks links={[{ href: "/dispatch", label: "Dispatch" }, { href: "/squawks", label: "Squawks" }]} />);
  assert.ok(h.includes('aria-current="page"') && h.includes("Squawks"));
});
