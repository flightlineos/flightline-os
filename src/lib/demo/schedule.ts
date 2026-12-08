// Mock schedule for the landing-page demo board. Pure and deterministic: the same date always
// produces the same flights (so prev/next feels like a real calendar), and different dates differ.
import { GRID } from "@/lib/dispatch/grid";
import { gridRange, zonedToUtcMs } from "@/lib/dispatch/time";
import type { AircraftLite, DispatchData, PersonLite, ReservationLite } from "@/lib/dispatch/types";

const AIRCRAFT: AircraftLite[] = [
  { id: "ac-172fl", tail: "N172FL", makeModel: "Cessna 172S", status: "available", groundedReason: null, isForHire: true, currentHobbs: 4812.4, currentTach: 3920.1, hoursTo100: 42.6, daysToAnnual: 118, daysToElt: 200, daysToTransponder: 400, hourlyRateCents: null, billingBasis: "hobbs" as const, fuelBilling: "wet" as const, fuelPriceCentsPerGal: null },
  { id: "ac-28pa", tail: "N28PA", makeModel: "Piper Archer", status: "available", groundedReason: null, isForHire: true, currentHobbs: 3190.8, currentTach: 2711.5, hoursTo100: 8.4, daysToAnnual: 61, daysToElt: 90, daysToTransponder: 300, hourlyRateCents: null, billingBasis: "hobbs" as const, fuelBilling: "wet" as const, fuelPriceCentsPerGal: null },
  { id: "ac-152tw", tail: "N152TW", makeModel: "Cessna 152", status: "available", groundedReason: null, isForHire: true, currentHobbs: 7015.2, currentTach: 6102.9, hoursTo100: 68.1, daysToAnnual: 240, daysToElt: 150, daysToTransponder: 500, hourlyRateCents: null, billingBasis: "hobbs" as const, fuelBilling: "wet" as const, fuelPriceCentsPerGal: null },
  { id: "ac-940da", tail: "N940DA", makeModel: "Diamond DA40", status: "grounded", groundedReason: "Squawk: left mag drop 175 RPM on run-up", isForHire: true, currentHobbs: 2210.3, currentTach: 1904.7, hoursTo100: 31.0, daysToAnnual: 180, daysToElt: 220, daysToTransponder: 410, hourlyRateCents: null, billingBasis: "hobbs" as const, fuelBilling: "wet" as const, fuelPriceCentsPerGal: null },
];

const CFIS: PersonLite[] = [
  { id: "cfi-miller", name: "M. Miller", active: true },
  { id: "cfi-ortiz", name: "S. Ortiz", active: true },
  { id: "cfi-nguyen", name: "K. Nguyen", active: true },
];

const STUDENTS: PersonLite[] = ["J. Carter", "A. Brooks", "R. Patel", "D. Kim", "L. Shaw", "T. Reyes", "E. Walsh", "B. Okafor", "C. Lund", "H. Moreau"].map(
  (name, i) => ({ id: `stu-${i}`, name, active: true })
);

type Kind = { flightType: ReservationLite["flightType"]; hours: number; needsAircraft: boolean; needsCfi: boolean; note: string };
const LESSONS: Kind[] = [
  { flightType: "dual", hours: 1.5, needsAircraft: true, needsCfi: true, note: "Steep turns & slow flight" },
  { flightType: "dual", hours: 2, needsAircraft: true, needsCfi: true, note: "Pattern work, short/soft field" },
  { flightType: "dual", hours: 2, needsAircraft: true, needsCfi: true, note: "ILS & VOR approaches" },
  { flightType: "solo", hours: 1.5, needsAircraft: true, needsCfi: false, note: "Solo pattern work" },
  { flightType: "solo", hours: 3, needsAircraft: true, needsCfi: false, note: "Solo cross-country" },
  { flightType: "sim", hours: 1.5, needsAircraft: false, needsCfi: true, note: "AATD instrument hold entries" },
  { flightType: "ground", hours: 1, needsAircraft: false, needsCfi: true, note: "Checkride prep: airspace" },
];

/** Small seeded PRNG (mulberry32) keyed by the date string. */
function rng(seedText: string): () => number {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Interval = [number, number];
const overlaps = (list: Interval[], [s, e]: Interval) => list.some(([a, b]) => s < b && e > a);

export function buildDemoDispatchData(date: string, timezone: string, nowMs: number): DispatchData {
  const rand = rng(date);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const { startMs: gridStartMs, endMs: gridEndMs } = gridRange(date, timezone, GRID.startHour, GRID.endHour);
  const todayStart = zonedToUtcMs(date, 0, 0, timezone);
  const isToday = nowMs >= todayStart && nowMs < todayStart + 24 * 3_600_000;
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const target = weekday === 0 ? 7 : weekday === 6 ? 12 : 10 + Math.floor(rand() * 4);

  const busy = new Map<string, Interval[]>();
  const book = (key: string, iv: Interval) => busy.set(key, [...(busy.get(key) ?? []), iv]);
  const free = (key: string, iv: Interval) => !overlaps(busy.get(key) ?? [], iv);
  const flyable = AIRCRAFT.filter((a) => a.status === "available");
  const reservations: ReservationLite[] = [];

  for (let attempt = 0; attempt < 120 && reservations.length < target; attempt++) {
    const lesson = pick(LESSONS);
    const startHalfHours = 7 * 2 + Math.floor(rand() * ((19 - 7) * 2)); // 07:00–18:30 starts
    const startMs = zonedToUtcMs(date, Math.floor(startHalfHours / 2), (startHalfHours % 2) * 30, timezone);
    const endMs = startMs + lesson.hours * 3_600_000;
    if (endMs > gridEndMs) continue;
    const iv: Interval = [startMs, endMs];

    const aircraft = lesson.needsAircraft ? flyable.find((a) => free(a.id, iv) && rand() > 0.25) ?? flyable.find((a) => free(a.id, iv)) : null;
    if (lesson.needsAircraft && !aircraft) continue;
    const cfi = lesson.needsCfi ? CFIS.find((c) => free(c.id, iv) && rand() > 0.3) ?? CFIS.find((c) => free(c.id, iv)) : null;
    if (lesson.needsCfi && !cfi) continue;
    const student = STUDENTS.find((s) => free(s.id, iv) && rand() > 0.4) ?? STUDENTS.find((s) => free(s.id, iv));
    if (!student) continue;

    if (aircraft) book(aircraft.id, iv);
    if (cfi) book(cfi.id, iv);
    book(student.id, iv);

    const done = endMs <= nowMs;
    reservations.push({
      id: `demo-${date}-${reservations.length}`,
      flightType: lesson.flightType,
      status: done ? "checked_in" : "booked",
      aircraftId: aircraft?.id ?? null,
      cfiId: cfi?.id ?? null,
      studentId: student.id,
      studentName: student.name,
      cfiName: cfi?.name ?? null,
      tail: aircraft?.tail ?? null,
      departureAirportId: null,
      icao: null,
      startMs,
      endMs,
      estimatedTachHours: aircraft ? Math.round(lesson.hours * 0.85 * 10) / 10 : null,
      soloSupervision: lesson.flightType === "solo",
      notes: lesson.note,
      weatherHold: !done && !!aircraft && rand() < 0.08,
    });
  }

  return {
    date,
    timezone,
    gridStartMs,
    gridEndMs,
    startHour: GRID.startHour,
    endHour: GRID.endHour,
    isToday,
    viewerRole: "dispatcher",
    webhookConfigured: false,
    airports: [],
    aircraft: AIRCRAFT,
    cfis: CFIS,
    students: STUDENTS,
    reservations: reservations.sort((a, b) => a.startMs - b.startMs),
  };
}
