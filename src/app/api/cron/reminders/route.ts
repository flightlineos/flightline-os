import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { sendDayAheadReminders } from "@/lib/email/flights";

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
  return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = run;
export const POST = run;
