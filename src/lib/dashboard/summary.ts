// Pure: turns a school's rows into the numbers on the owner's dashboard. No database, so it can be tested.
import { addDays, todayInTz } from "@/lib/dispatch/time";

/** Each headline number covers the last 30 days, compared with the 30 before. Calendar months would read $0 on the 1st. */
export const PERIOD_DAYS = 30;
export const CHART_WEEKS = 8;
export const HISTORY_DAYS = PERIOD_DAYS * 2;

export type MoneyEntry = { id: string; kind: "charge" | "payment" | "adjustment"; lineKey: string | null; checkinId: string | null; amountCents: number; voidsEntryId: string | null; externalRef: string | null; atMs: number };
export type FlownRow = { checkinId: string; atMs: number; hobbsHours: number; cfiMinutes: number; aircraftId: string | null; cfiId: string | null };

/**
 * Which total an entry belongs to. Voiding something, refunding it or losing a card dispute takes it back
 * out of the total it was in; credits and discounts come off what was billed.
 */
export function moneySide(e: MoneyEntry, kindOf: (id: string) => string | undefined): "billed" | "collected" {
  if (e.kind === "payment") return "collected";
  if (e.kind === "charge") return "billed";
  if (e.voidsEntryId) return kindOf(e.voidsEntryId) === "payment" ? "collected" : "billed";
  return /^stripe:(re|dp):/.test(e.externalRef ?? "") ? "collected" : "billed";
}

export type Headline = { now: number; before: number };
export type WeekBar = { from: string; to: string; billedCents: number; collectedCents: number };
export type Totals = {
  billed: Headline; collected: Headline; hours: Headline; flights: Headline;
  /** False until the school has enough history for the earlier 30 days to be a fair comparison. */
  comparable: boolean;
  weeks: WeekBar[];
  byAircraft: Map<string, { hours: number; billedCents: number }>;
  byInstructor: Map<string, { hours: number; billedCents: number }>;
};

const tenth = (n: number) => Math.round(n * 10) / 10;

export function buildTotals(input: { today: string; timezone: string; money: MoneyEntry[]; voidedKinds: Map<string, string>; flown: FlownRow[]; firstActivityMs: number | null }): Totals {
  const { today, timezone } = input;
  const nowFrom = addDays(today, -(PERIOD_DAYS - 1)), beforeFrom = addDays(nowFrom, -PERIOD_DAYS);
  const period = (date: string) => (date > today ? null : date >= nowFrom ? "now" : date >= beforeFrom ? "before" : null);
  const weeks: WeekBar[] = Array.from({ length: CHART_WEEKS }, (_, i) => {
    const to = addDays(today, -7 * (CHART_WEEKS - 1 - i));
    return { from: addDays(to, -6), to, billedCents: 0, collectedCents: 0 };
  });
  const zero = (): Headline => ({ now: 0, before: 0 });
  const billed = zero(), collected = zero(), hours = zero(), flights = zero();
  const byAircraft = new Map<string, { hours: number; billedCents: number }>(), byInstructor = new Map<string, { hours: number; billedCents: number }>();
  const add = (m: typeof byAircraft, id: string, h: number, c: number) => { const x = m.get(id) ?? { hours: 0, billedCents: 0 }; x.hours += h; x.billedCents += c; m.set(id, x); };

  const kinds = new Map(input.voidedKinds);
  for (const e of input.money) kinds.set(e.id, e.kind);
  const voided = new Set(input.money.flatMap((e) => (e.voidsEntryId ? [e.voidsEntryId] : [])));
  const flightOf = new Map(input.flown.map((f) => [f.checkinId, f]));
  for (const e of input.money) {
    const date = todayInTz(timezone, e.atMs), p = period(date), week = weeks.find((w) => date >= w.from && date <= w.to);
    if (moneySide(e, (id) => kinds.get(id)) === "billed") {
      if (p) billed[p] += e.amountCents;
      if (week) week.billedCents += e.amountCents;
    } else {
      if (p) collected[p] -= e.amountCents;
      if (week) week.collectedCents -= e.amountCents;
    }
    const f = e.checkinId && p === "now" && !voided.has(e.id) ? flightOf.get(e.checkinId) : undefined;
    if (f?.aircraftId && e.lineKey === "aircraft") add(byAircraft, f.aircraftId, 0, e.amountCents);
    if (f?.cfiId && e.lineKey === "instructor") add(byInstructor, f.cfiId, 0, e.amountCents);
  }
  for (const f of input.flown) {
    const p = period(todayInTz(timezone, f.atMs));
    if (!p) continue;
    if (f.aircraftId) { hours[p] += f.hobbsHours; flights[p] += 1; }
    if (p !== "now") continue;
    if (f.aircraftId) add(byAircraft, f.aircraftId, f.hobbsHours, 0);
    if (f.cfiId) add(byInstructor, f.cfiId, f.cfiMinutes / 60, 0);
  }
  hours.now = tenth(hours.now); hours.before = tenth(hours.before);
  for (const m of [byAircraft, byInstructor]) for (const x of m.values()) x.hours = tenth(x.hours);
  // A school that started partway through the earlier 30 days would show growth it didn't have.
  const comparable = input.firstActivityMs !== null && todayInTz(timezone, input.firstActivityMs) <= addDays(beforeFrom, 3);
  return { billed, collected, hours, flights, comparable, weeks, byAircraft, byInstructor };
}

/** "Up 12%" against the 30 days before, or null when there's nothing fair to compare with. */
export function change(h: Headline, comparable: boolean): { dir: "up" | "down" | "flat"; pct: number } | null {
  if (!comparable || h.before <= 0) return null;
  const pct = Math.round(((h.now - h.before) / h.before) * 100);
  return { dir: pct > 0 ? "up" : pct < 0 ? "down" : "flat", pct: Math.abs(pct) };
}

export type AttentionItem = { key: string; tone: "red" | "amber"; title: string; detail: string; href: string; cta: string };
export type FleetCheck = { id: string; tail: string; status: "available" | "grounded" | "maintenance"; groundedReason: string | null; hoursTo100: number | null; daysToAnnual: number | null; daysToElt: number | null; daysToTransponder: number | null };

const HUNDRED_SOON = 10, DATE_SOON = 30;
const inDays = (n: number) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);
const ago = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** The inspection that runs out first on one airplane: overdue before due soon. Null when nothing is close. */
export function inspectionAlert(a: FleetCheck): { tone: "red" | "amber"; text: string } | null {
  const over: string[] = [], soon: { n: number; text: string }[] = [];
  if (a.hoursTo100 !== null) {
    if (a.hoursTo100 <= 0) over.push(a.hoursTo100 === 0 ? "100-hour due now" : `100-hour overdue by ${Math.abs(a.hoursTo100).toFixed(1)} hr`);
    else if (a.hoursTo100 <= HUNDRED_SOON) soon.push({ n: a.hoursTo100, text: `100-hour due in ${a.hoursTo100.toFixed(1)} hr` });
  }
  for (const [name, d] of [["Annual", a.daysToAnnual], ["ELT", a.daysToElt], ["Transponder", a.daysToTransponder]] as const) {
    if (d === null) continue;
    if (d < 0) over.push(`${name} overdue by ${ago(-d)}`);
    else if (d <= DATE_SOON) soon.push({ n: d, text: `${name} due ${inDays(d)}` });
  }
  if (over.length) return { tone: "red", text: over.join(", ") };
  soon.sort((x, y) => x.n - y.n);
  return soon.length ? { tone: "amber", text: soon.map((s) => s.text).join(", ") } : null;
}

const names = (xs: string[]) => (xs.length <= 2 ? xs.join(" and ") : `${xs[0]}, ${xs[1]} and ${xs.length - 2} more`);

/** What the owner should deal with, most serious first. Empty when all is well. */
export function buildAttention(input: {
  fleet: FleetCheck[];
  waiting: { date: string; studentName: string }[]; // ended, not checked in, oldest first
  unbilled: number;
  blockedSolos: { date: string; studentName: string }[];
  expiringStudents: string[];
}): AttentionItem[] {
  const out: AttentionItem[] = [];
  for (const a of input.fleet) {
    const alert = inspectionAlert(a);
    if (a.status === "grounded") out.push({ key: `fleet-${a.id}`, tone: "red", title: `${a.tail} is grounded`, detail: a.groundedReason || (alert?.tone === "red" ? alert.text : "It can't be booked until it's cleared."), href: "/maintenance", cta: "Open Fleet" });
    else if (alert) out.push({ key: `fleet-${a.id}`, tone: alert.tone, title: a.tail, detail: alert.text, href: "/maintenance", cta: "Open Fleet" });
  }
  if (input.blockedSolos.length) out.push({
    key: "solos", tone: "red", title: `${input.blockedSolos.length} booked ${input.blockedSolos.length === 1 ? "solo has" : "solos have"} an expired endorsement or medical`,
    detail: names([...new Set(input.blockedSolos.map((s) => s.studentName))]), href: "/training", cta: "Open Training",
  });
  const w = input.waiting.length;
  if (w) out.push({
    key: "waiting", tone: "amber", title: `${w} ${w === 1 ? "flight is" : "flights are"} waiting for check-in`,
    detail: w === 1 ? `${input.waiting[0].studentName} isn't billed until it's checked in.` : "Students aren't billed until they're checked in.", href: `/dispatch?date=${input.waiting[0].date}`, cta: "Check in",
  });
  if (input.unbilled) out.push({
    key: "unbilled", tone: "amber", title: `${input.unbilled} ${input.unbilled === 1 ? "flight was" : "flights were"} never billed`,
    detail: "No rate was set at check-in.", href: "/billing", cta: "Open Billing",
  });
  const e = input.expiringStudents.length;
  if (e) out.push({
    key: "expiring", tone: "amber", title: `${e} ${e === 1 ? "student has" : "students have"} a solo endorsement or medical expiring within 14 days`,
    detail: names(input.expiringStudents), href: "/training", cta: "Open Training",
  });
  return out.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "red" ? -1 : 1));
}
