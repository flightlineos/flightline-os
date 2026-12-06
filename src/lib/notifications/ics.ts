export type BookingCalendarEvent = {
  reservationId: string;
  sequence?: number;
  method: "REQUEST" | "CANCEL";
  title: string;
  description: string;
  locationIcao: string;
  startIso: string;
  endIso: string;
  organizerEmail: string;
  attendeeEmail: string;
  attendeeName: string;
};

function toIcsUtc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  }
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

export function buildReservationIcs(ev: BookingCalendarEvent): string {
  const uid = `reservation-${ev.reservationId}@flightlineos.com`;
  const nowUtc = toIcsUtc(new Date().toISOString());
  const startUtc = toIcsUtc(ev.startIso);
  const endUtc = toIcsUtc(ev.endIso);
  const status = ev.method === "CANCEL" ? "CANCELLED" : "CONFIRMED";
  const seq = ev.sequence ?? 0;

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//FlightLine OS//Aviation Dispatch//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${ev.method}`,
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${nowUtc}`,
    `DTSTART:${startUtc}`,
    `DTEND:${endUtc}`,
    `SEQUENCE:${seq}`,
    `STATUS:${status}`,
    `SUMMARY:${escapeIcsText(ev.title)}`,
    `DESCRIPTION:${escapeIcsText(ev.description)}`,
    `LOCATION:${escapeIcsText(ev.locationIcao)}`,
    `ORGANIZER;CN=FlightLine Dispatch:mailto:${ev.organizerEmail}`,
    `ATTENDEE;CN=${escapeIcsText(ev.attendeeName)};RSVP=TRUE:mailto:${ev.attendeeEmail}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
