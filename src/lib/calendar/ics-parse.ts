// Reads an iCalendar (.ics) feed (Google, Apple, Outlook) into busy time ranges. Pure: no I/O.
// Only times are kept: titles, locations and attendees are never read into the result.
import { zonedToUtcMs } from "@/lib/dispatch/time";

export type BusyRange = { startMs: number; endMs: number };

type Prop = { name: string; params: Record<string, string>; value: string };
type RawEvent = Prop[];

/** Outlook publishes Windows time zone names; map the common US/Canada ones to IANA. */
const WINDOWS_TZ: Record<string, string> = {
  "Eastern Standard Time": "America/New_York", "Central Standard Time": "America/Chicago", "Mountain Standard Time": "America/Denver",
  "US Mountain Standard Time": "America/Phoenix", "Pacific Standard Time": "America/Los_Angeles", "Alaskan Standard Time": "America/Anchorage",
  "Hawaiian Standard Time": "Pacific/Honolulu", "Atlantic Standard Time": "America/Halifax", "Newfoundland Standard Time": "America/St_Johns",
  "UTC": "UTC", "GMT Standard Time": "Europe/London",
};

function validTz(tz: string): boolean {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

export function resolveTz(tzid: string | undefined, fallback: string): string {
  if (!tzid) return fallback;
  const t = tzid.replace(/^"|"$/g, "").replace(/^\/.*?\/(?=[A-Za-z]+\/)/, ""); // some feeds prefix "/mozilla.org/20050126_1/"
  if (validTz(t)) return t;
  return WINDOWS_TZ[t] ?? fallback;
}

function unfold(text: string): string[] {
  return text.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/).filter((l) => l.length > 0);
}

function parseLine(line: string): Prop | null {
  // NAME;PARAM=VAL;PARAM="V:AL":VALUE  (the value starts at the first colon outside quotes)
  let inQuote = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ":" && !inQuote) { colon = i; break; }
  }
  if (colon < 0) return null;
  const head = line.slice(0, colon).split(";");
  const params: Record<string, string> = {};
  for (const p of head.slice(1)) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: head[0].toUpperCase(), params, value: line.slice(colon + 1).trim() };
}

function events(text: string): RawEvent[] {
  const out: RawEvent[] = [];
  let cur: RawEvent | null = null;
  let depth = 0; // nested components inside a VEVENT (VALARM) are skipped
  for (const line of unfold(text)) {
    const p = parseLine(line);
    if (!p) continue;
    if (p.name === "BEGIN") {
      if (p.value.toUpperCase() === "VEVENT" && !cur) { cur = []; depth = 0; } else if (cur) depth++;
      continue;
    }
    if (p.name === "END") {
      if (cur && depth > 0) { depth--; continue; }
      if (cur && p.value.toUpperCase() === "VEVENT") { out.push(cur); cur = null; }
      continue;
    }
    if (cur && depth === 0) cur.push(p);
  }
  return out;
}

const get = (e: RawEvent, name: string) => e.find((p) => p.name === name);

type Stamp = { allDay: boolean; date: string; hh: number; mm: number; ss: number; utc: boolean; tz: string };

function parseStamp(p: Prop, fallbackTz: string): Stamp | null {
  const v = p.value;
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (!m[4]) return { allDay: true, date, hh: 0, mm: 0, ss: 0, utc: false, tz: resolveTz(p.params.TZID, fallbackTz) };
  return { allDay: false, date, hh: Number(m[4]), mm: Number(m[5]), ss: Number(m[6] ?? 0), utc: !!m[7], tz: m[7] ? "UTC" : resolveTz(p.params.TZID, fallbackTz) };
}

function stampMs(s: Stamp): number {
  if (s.utc) return Date.UTC(Number(s.date.slice(0, 4)), Number(s.date.slice(5, 7)) - 1, Number(s.date.slice(8, 10)), s.hh, s.mm, s.ss);
  return zonedToUtcMs(s.date, s.hh, s.mm, s.tz) + s.ss * 1000;
}

/** ISO 8601 duration (P1D, PT1H30M, P1W) to ms. */
export function durationMs(v: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v);
  if (!m) return null;
  const ms = ((Number(m[2] ?? 0) * 7 + Number(m[3] ?? 0)) * 86_400 + Number(m[4] ?? 0) * 3600 + Number(m[5] ?? 0) * 60 + Number(m[6] ?? 0)) * 1000;
  return m[1] === "-" ? -ms : ms;
}

// ---- dates as "YYYY-MM-DD" strings (wall-clock calendar math, no time zones) ----
const toUtcDay = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
const fromUtcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDaysStr = (d: string, n: number) => fromUtcDay(toUtcDay(d) + n * 86_400_000);
const weekday = (d: string) => new Date(toUtcDay(d)).getUTCDay(); // 0 = Sunday
const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const daysInMonth = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
const ymd = (y: number, m0: number, d: number) => fromUtcDay(Date.UTC(y, m0, d));

type Rule = { freq: string; interval: number; count: number | null; untilMs: number | null; byDay: { n: number; day: number }[]; byMonthDay: number[] };

function parseRule(v: string, fallbackTz: string): Rule | null {
  const parts: Record<string, string> = {};
  for (const kv of v.split(";")) { const [k, val] = kv.split("="); if (k && val) parts[k.toUpperCase()] = val; }
  const freq = parts.FREQ;
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) return null;
  let untilMs: number | null = null;
  if (parts.UNTIL) {
    const s = parseStamp({ name: "UNTIL", params: {}, value: parts.UNTIL }, fallbackTz);
    // A date-only UNTIL includes that whole day.
    if (s) untilMs = s.allDay ? stampMs(s) + 86_400_000 - 1 : stampMs(s);
  }
  const byDay = (parts.BYDAY ?? "").split(",").filter(Boolean).map((t) => {
    const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(t.toUpperCase());
    return m ? { n: m[1] ? Number(m[1]) : 0, day: DAYS.indexOf(m[2]) } : null;
  }).filter((x): x is { n: number; day: number } => !!x);
  const byMonthDay = (parts.BYMONTHDAY ?? "").split(",").filter(Boolean).map(Number).filter((n) => Number.isInteger(n) && n !== 0 && Math.abs(n) <= 31);
  return { freq, interval: Math.max(1, Number(parts.INTERVAL ?? 1) || 1), count: parts.COUNT ? Math.max(0, Number(parts.COUNT) || 0) : null, untilMs, byDay, byMonthDay };
}

/** Local dates of every occurrence, in order, starting at the event's own first date. */
function* occurrenceDates(start: string, r: Rule): Generator<string> {
  const y0 = Number(start.slice(0, 4)), m0 = Number(start.slice(5, 7)) - 1, d0 = Number(start.slice(8, 10));
  const plain = (d: string) => d >= start;
  for (let i = 0; i < 20_000; i++) {
    let dates: string[] = [];
    if (r.freq === "DAILY") {
      const d = addDaysStr(start, i * r.interval);
      dates = r.byDay.length && !r.byDay.some((b) => b.day === weekday(d)) ? [] : [d];
    } else if (r.freq === "WEEKLY") {
      const weekStart = addDaysStr(start, i * 7 * r.interval - ((weekday(start) + 6) % 7)); // Monday of that week
      const wanted = r.byDay.length ? r.byDay.map((b) => b.day) : [weekday(start)];
      dates = [...new Set(wanted)].map((day) => addDaysStr(weekStart, (day + 6) % 7)).sort();
    } else if (r.freq === "MONTHLY") {
      const total = m0 + i * r.interval;
      const y = y0 + Math.floor(total / 12), m = total % 12, dim = daysInMonth(y, m);
      if (r.byDay.length) {
        for (const b of r.byDay) {
          const all: string[] = [];
          for (let d = 1; d <= dim; d++) if (new Date(Date.UTC(y, m, d)).getUTCDay() === b.day) all.push(ymd(y, m, d));
          if (b.n === 0) dates.push(...all);
          else { const pick = b.n > 0 ? all[b.n - 1] : all[all.length + b.n]; if (pick) dates.push(pick); }
        }
      } else {
        const days = r.byMonthDay.length ? r.byMonthDay : [d0];
        for (const n of days) { const d = n > 0 ? n : dim + n + 1; if (d >= 1 && d <= dim) dates.push(ymd(y, m, d)); }
      }
      dates.sort();
    } else {
      const y = y0 + i * r.interval;
      if (d0 <= daysInMonth(y, m0)) dates = [ymd(y, m0, d0)]; // Feb 29 only in leap years
    }
    for (const d of dates) if (plain(d)) yield d;
  }
}

export type ParseResult = { busy: BusyRange[]; events: number };

/**
 * Busy ranges that overlap [fromMs, toMs). Skips cancelled events and ones marked "free" (TRANSP:TRANSPARENT).
 * Expands repeating events (RRULE) with EXDATE and moved/cancelled single occurrences (RECURRENCE-ID).
 */
export function parseBusy(text: string, fromMs: number, toMs: number, fallbackTz: string): ParseResult {
  const raw = events(text);
  const out: BusyRange[] = [];
  // Single occurrences that were moved or cancelled: UID → start times (ms) to drop from the series.
  const overridden = new Map<string, Set<number>>();
  for (const e of raw) {
    const rid = get(e, "RECURRENCE-ID");
    const uid = get(e, "UID")?.value;
    if (rid && uid) {
      const s = parseStamp(rid, fallbackTz);
      if (s) (overridden.get(uid) ?? overridden.set(uid, new Set()).get(uid)!).add(stampMs(s));
    }
  }
  const keep = (startMs: number, endMs: number) => { if (endMs > fromMs && startMs < toMs && endMs > startMs) out.push({ startMs, endMs }); };

  for (const e of raw) {
    if ((get(e, "STATUS")?.value ?? "").toUpperCase() === "CANCELLED") continue;
    if ((get(e, "TRANSP")?.value ?? "").toUpperCase() === "TRANSPARENT") continue;
    const dtStart = get(e, "DTSTART");
    const start = dtStart && parseStamp(dtStart, fallbackTz);
    if (!start) continue;
    const dtEnd = get(e, "DTEND");
    const end = dtEnd && parseStamp(dtEnd, start.tz);
    const dur = get(e, "DURATION");
    const firstStartMs = stampMs(start);
    let lengthMs = end ? stampMs(end) - firstStartMs : dur ? durationMs(dur.value) ?? 0 : start.allDay ? 86_400_000 : 0;
    if (!(lengthMs > 0)) continue;
    lengthMs = Math.min(lengthMs, 31 * 86_400_000);

    const rrule = get(e, "RRULE");
    const isOverride = !!get(e, "RECURRENCE-ID");
    const rule = rrule && !isOverride ? parseRule(rrule.value, fallbackTz) : null;
    if (!rule) { keep(firstStartMs, firstStartMs + lengthMs); continue; }

    const uid = get(e, "UID")?.value ?? "";
    const skip = new Set<number>(overridden.get(uid) ?? []);
    for (const ex of e.filter((p) => p.name === "EXDATE")) {
      for (const v of ex.value.split(",")) {
        const s = parseStamp({ name: "EXDATE", params: ex.params, value: v.trim() }, start.tz);
        if (s) skip.add(s.allDay && !start.allDay ? stampMs({ ...start, date: s.date }) : stampMs(s));
      }
    }
    let n = 0;
    for (const date of occurrenceDates(start.date, rule)) {
      const sMs = stampMs({ ...start, date });
      if (rule.untilMs !== null && sMs > rule.untilMs) break;
      if (rule.count !== null && n >= rule.count) break;
      n++;
      if (sMs >= toMs) break;
      if (!skip.has(sMs)) keep(sMs, sMs + lengthMs);
    }
  }
  return { busy: mergeRanges(out), events: raw.length };
}

/** Sorted, with overlapping or touching ranges joined. */
export function mergeRanges(rs: BusyRange[]): BusyRange[] {
  const s = [...rs].sort((a, b) => a.startMs - b.startMs);
  const out: BusyRange[] = [];
  for (const r of s) {
    const last = out[out.length - 1];
    if (last && r.startMs <= last.endMs) last.endMs = Math.max(last.endMs, r.endMs);
    else out.push({ ...r });
  }
  return out;
}
