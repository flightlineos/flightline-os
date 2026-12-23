// Builds the subscribe-able calendar (all of one person's flights). Pure: no I/O.

export type FeedFlight = {
  id: string;
  startMs: number;
  endMs: number;
  status: "booked" | "checked_in";
  flightType: string;
  tail: string | null;
  /** For an instructor's calendar: the student. For a student's: the instructor. */
  otherName: string | null;
  otherRole: "student" | "instructor";
  weatherHold: boolean;
};

const TYPE: Record<string, string> = { dual: "Lesson", solo: "Solo", ground: "Ground lesson", sim: "Simulator", rental: "Rental", checkride: "Checkride" };

const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Lines longer than 75 octets are folded, as the iCalendar spec requires. */
function fold(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch, "utf8") > (parts.length ? 74 : 75)) { parts.push(cur); cur = ""; }
    cur += ch;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

export function eventTitle(f: FeedFlight): string {
  const what = TYPE[f.flightType] ?? "Flight";
  const bits = [what, f.tail, f.otherName ? (f.otherRole === "student" ? f.otherName : `with ${f.otherName}`) : null].filter(Boolean);
  return `${f.weatherHold ? "Weather hold: " : ""}${bits.join(" · ")}`;
}

export function buildFeed(p: { calendarName: string; schoolName: string; location: string | null; appUrl: string; flights: FeedFlight[]; nowMs?: number }): string {
  const stamp = utc(p.nowMs ?? Date.now());
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Flightline OS//Calendar feed//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(p.calendarName)}`, "X-PUBLISHED-TTL:PT1H", "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
  ];
  for (const f of p.flights) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:reservation-${f.id}@flightlineos.com`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${utc(f.startMs)}`,
      `DTEND:${utc(f.endMs)}`,
      `SUMMARY:${esc(eventTitle(f))}`,
      `DESCRIPTION:${esc(`${p.schoolName}${f.status === "checked_in" ? " · flown" : ""}\nOpen Flightline: ${p.appUrl}`)}`,
      ...(p.location ? [`LOCATION:${esc(p.location)}`] : []),
      "STATUS:CONFIRMED",
      "TRANSP:OPAQUE",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
