// Sample data for the homepage's dashboard animation. Pure, and the totals agree with each other the way a real school's would.
import type { DashboardData } from "@/lib/dashboard/load";
import { buildAttention, inspectionAlert } from "@/lib/dashboard/summary";
import { addDays, zonedToUtcMs } from "@/lib/dispatch/time";

const WEEKS = [[9_120, 8_740], [10_240, 9_610], [11_630, 11_920], [10_905, 10_180], [13_420, 12_630], [12_815, 13_305], [14_130, 13_220], [13_540, 12_910]];
const FLEET = [["N172FL", "Cessna 172S", 84.2, 165, 42.6], ["N28PA", "Piper Archer", 76.5, 175, 8.4], ["N152TW", "Cessna 152", 71.3, 135, 68.1], ["N940DA", "Diamond DA40", 50.6, 195, 31.0]] as const;
const CFIS = [["Maria Ortiz", 58.4, 11], ["Sam Miller", 51.2, 9], ["Kevin Nguyen", 48.0, 8]] as const;
const CFI_RATE = 65;
const OWING = [["Owen Price", 1_840], ["Tomas Reyes", 1_275], ["Ben Okafor", 640], ["Emma Walsh", 415]] as const;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** The flight the animation checks in: 1.6 Hobbs hours in the Archer with Kevin. */
export const DEMO_FLIGHT = { id: "wait", student: "Avery Brooks", tail: "N28PA", cfi: "Kevin Nguyen", hobbs: 1.6, tach: 1.4, aircraftCents: 28_000, cfiCents: 10_400 };
export const DEMO_PAYER = "Owen Price";

const attentionFor = (fleet: DashboardData["fleet"], today: string, waiting: boolean) => buildAttention({
  fleet: fleet.map((a) => ({ id: a.id, tail: a.tail, status: a.status, groundedReason: null, hoursTo100: a.hoursTo100, daysToAnnual: 120, daysToElt: null, daysToTransponder: null })),
  waiting: waiting ? [{ date: today, studentName: DEMO_FLIGHT.student }] : [], unbilled: 0, blockedSolos: [], expiringStudents: ["Daniel Kim"],
});
const withAlert = (a: Omit<DashboardData["fleet"][number], "alert">) => ({ ...a, alert: inspectionAlert({ ...a, groundedReason: null, daysToAnnual: 120, daysToElt: null, daysToTransponder: null }) });

export function buildDemoDashboard(today: string, timezone: string): DashboardData {
  const at = (hh: number, mm: number) => zonedToUtcMs(today, hh, mm, timezone);
  const flight = (id: string, hh: number, mm: number, studentName: string, tail: string, cfiName: string | null, done: boolean) =>
    ({ id, startMs: at(hh, mm), endMs: at(hh + 2, mm), type: cfiName ? "dual" as const : "solo" as const, status: done ? "checked_in" as const : "booked" as const, studentName, cfiName, tail, weatherHold: false });
  const fleet = FLEET.map(([tail, makeModel, hours, rate, hoursTo100]) => withAlert({ id: tail, tail, makeModel, status: "available", hours, billedCents: Math.round(hours * rate) * 100, hoursTo100, openSquawks: 0 }));
  const instructors = CFIS.map(([name, hours, upcoming]) => ({ id: name, name, hours, billedCents: Math.round(hours * CFI_RATE) * 100, upcoming }));
  const owing = OWING.map(([name, d]) => ({ id: name, name, balanceCents: d * 100 }));
  return {
    timezone, today, hasFlights: true, hasHistory: true, comparable: true,
    billed: { now: sum([...fleet, ...instructors].map((x) => x.billedCents)), before: 4_385_000 },
    collected: { now: 5_497_000, before: 4_264_000 },
    hours: { now: Math.round(sum(fleet.map((a) => a.hours)) * 10) / 10, before: 218.4 }, flights: { now: 186, before: 143 },
    weeks: WEEKS.map(([b, c], i) => { const to = addDays(today, -7 * (WEEKS.length - 1 - i)); return { from: addDays(to, -6), to, billedCents: b * 100, collectedCents: c * 100 }; }),
    owedCents: sum(owing.map((o) => o.balanceCents)), owing, owingCount: owing.length,
    attention: attentionFor(fleet, today, true),
    todayFlights: [
      flight("a", 8, 0, "Riya Patel", "N152TW", "Sam Miller", true), flight("b", 8, 0, "Jamie Carter", "N172FL", "Maria Ortiz", true),
      flight(DEMO_FLIGHT.id, 10, 30, DEMO_FLIGHT.student, DEMO_FLIGHT.tail, DEMO_FLIGHT.cfi, false),
      flight("c", 13, 0, "Lena Shaw", "N172FL", null, false), flight("d", 15, 30, "Emma Walsh", "N940DA", "Maria Ortiz", false),
    ],
    weekAhead: [5, 7, 3, 6, 8, 6, 7].map((flights, i) => ({ date: addDays(today, i), flights })),
    fleet, instructors, toCall: [{ id: "noah", name: "Noah Fischer", daysSinceFlown: 23 }], activeStudents: 24,
  };
}

const lastWeek = (d: DashboardData, billed: number, collected: number) => d.weeks.map((w, i) => (i === d.weeks.length - 1 ? { ...w, billedCents: w.billedCents + billed, collectedCents: w.collectedCents + collected } : w));

/** The same dashboard once the waiting flight is checked in. */
export function afterCheckIn(d: DashboardData): DashboardData {
  const f = DEMO_FLIGHT, total = f.aircraftCents + f.cfiCents, tenth = (n: number) => Math.round(n * 10) / 10;
  const fleet = d.fleet.map((a) => (a.tail === f.tail ? withAlert({ ...a, hours: tenth(a.hours + f.hobbs), billedCents: a.billedCents + f.aircraftCents, hoursTo100: tenth(a.hoursTo100! - f.tach) }) : a));
  const owing = [...d.owing, { id: f.student, name: f.student, balanceCents: total }].sort((a, b) => b.balanceCents - a.balanceCents);
  return {
    ...d, fleet, owing, owingCount: owing.length, owedCents: d.owedCents + total, weeks: lastWeek(d, total, 0),
    billed: { ...d.billed, now: d.billed.now + total }, hours: { ...d.hours, now: tenth(d.hours.now + f.hobbs) }, flights: { ...d.flights, now: d.flights.now + 1 },
    instructors: d.instructors.map((p) => (p.name === f.cfi ? { ...p, hours: tenth(p.hours + f.hobbs), billedCents: p.billedCents + f.cfiCents } : p)),
    todayFlights: d.todayFlights.map((x) => (x.id === f.id ? { ...x, status: "checked_in" as const } : x)), attention: attentionFor(fleet, d.today, false),
  };
}

/** …and once the student with the biggest balance has paid it. */
export function afterPayment(d: DashboardData): DashboardData {
  const paid = d.owing.find((o) => o.name === DEMO_PAYER)?.balanceCents ?? 0, owing = d.owing.filter((o) => o.name !== DEMO_PAYER);
  return { ...d, owing, owingCount: owing.length, owedCents: d.owedCents - paid, collected: { ...d.collected, now: d.collected.now + paid }, weeks: lastWeek(d, 0, paid) };
}
