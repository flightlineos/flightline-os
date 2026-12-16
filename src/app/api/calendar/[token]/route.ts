import { NextResponse, type NextRequest } from "next/server";
import { loadFeed } from "@/lib/calendar/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A person's private calendar link (Google, Apple and Outlook re-read it on their own schedule). No sign-in: the signed link is the credential. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ics = await loadFeed(token).catch((e) => { console.error("[calendar] feed failed", e); return undefined; });
  if (ics === undefined) return new NextResponse("Try again later.", { status: 503, headers: { "Retry-After": "300" } });
  if (ics === null) return new NextResponse("This calendar link isn't active. Get a new one from FlightLine → Profile.", { status: 404 });
  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="flightline.ics"',
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    },
  });
}
