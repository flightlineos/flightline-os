import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { sendDayAheadReminders } from "@/lib/email/flights";
import { sendTrialEndingReminders } from "@/lib/email/trial";
import { refreshStaleBusy } from "@/lib/calendar/sync";
import { recordEvent } from "@/lib/founder/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(req: NextRequest): boolean {
  const secret = env().CRON_SECRET;
  if (!secret) return false; // disabled until CRON_SECRET is set
  return timingSafeEqual(digest(req.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}

/** Daily (Vercel Cron, ~evening in US time zones): reminders for flights 10-34 hours out. */
async function run(req: NextRequest) {
  if (!authorized(req)) return new NextResponse(null, { status: 401 });
  const result = await sendDayAheadReminders();
  // Also: "your free trial ends in a week" to schools about to be charged.
  const trials = await sendTrialEndingReminders().catch((e) => { console.error("[cron] trial reminders failed", e); return { schools: 0, emails: 0 }; });
  // And: re-read instructors' linked outside calendars (the board also refreshes them hourly while in use).
  const calendars = await refreshStaleBusy({ maxAgeMin: 180, limit: 100, deadlineMs: Date.now() + 25_000 });
  await recordEvent("cron", "reminders", JSON.stringify({ ...result, trials, calendars }));
  return NextResponse.json({ ok: true, ...result, trials, calendars }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = run;
export const POST = run;
