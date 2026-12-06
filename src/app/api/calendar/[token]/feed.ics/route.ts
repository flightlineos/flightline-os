import { NextResponse } from "next/server";

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const cal = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//FlightLine OS//Live Pilot Feed//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:FlightLine Schedule (${token.slice(0, 8)})`,
    "X-WR-TIMEZONE:UTC",
    "END:VCALENDAR",
  ].join("\r\n");

  return new NextResponse(cal, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="flightline-schedule.ics"',
      "Cache-Control": "no-store",
    },
  });
}
