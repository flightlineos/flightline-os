import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { deliverPending, type DeliverSummary } from "@/lib/outbox/deliver";
import { recordEvent } from "@/lib/founder/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(req: NextRequest): boolean {
  const secret = env().CRON_SECRET;
  if (!secret) return false; // cron disabled until CRON_SECRET is set
  const given = req.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(given), digest(`Bearer ${secret}`));
}

/**
 * Safety-net drainer for every tenant: retries, and events whose post-response delivery was cut off.
 * Call every minute with `Authorization: Bearer $CRON_SECRET` (Vercel Cron sends this automatically).
 */
async function run(req: NextRequest) {
  if (!authorized(req)) return new NextResponse(null, { status: 401 });
  const total: DeliverSummary = { claimed: 0, sent: 0, retry: 0, failed: 0 };
  const deadline = Date.now() + 45_000;
  for (let i = 0; i < 10 && Date.now() < deadline; i++) {
    const s = await deliverPending({ limit: 50 });
    total.claimed += s.claimed;
    total.sent += s.sent;
    total.retry += s.retry;
    total.failed += s.failed;
    if (s.claimed < 50) break;
  }
  await recordEvent("cron", "outbox", JSON.stringify(total));
  return NextResponse.json({ ok: true, ...total }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = run;
export const POST = run;
