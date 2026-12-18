import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { deleteExpiredDemos } from "@/lib/demo/sandbox";
import { recordEvent } from "@/lib/founder/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();
function authorized(req: NextRequest): boolean {
  const secret = env().CRON_SECRET;
  if (!secret) return false;
  return timingSafeEqual(digest(req.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}

/** Daily: deletes demo schools older than a day (starting a demo also sweeps a few). */
async function run(req: NextRequest) {
  if (!authorized(req)) return new NextResponse(null, { status: 401 });
  let deleted = 0;
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const n = await deleteExpiredDemos(25);
    deleted += n;
    if (n < 25) break;
  }
  await recordEvent("cron", "demo-cleanup", `deleted ${deleted} expired demos`);
  return NextResponse.json({ ok: true, deleted }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = run;
export const POST = run;
