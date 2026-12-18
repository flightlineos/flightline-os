import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { sendFounderDigest } from "@/lib/founder/digest";
import { errorText, recordEvent } from "@/lib/founder/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();
function authorized(req: NextRequest): boolean {
  const secret = env().CRON_SECRET;
  if (!secret) return false;
  return timingSafeEqual(digest(req.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}

/** Daily ~7am Central: the founder's "Do today" email (only on days something needs attention). */
async function run(req: NextRequest) {
  if (!authorized(req)) return new NextResponse(null, { status: 401 });
  try {
    const r = await sendFounderDigest();
    await recordEvent("cron", "digest", r.sent ? `sent ${r.items} items` : `not sent: ${r.reason ?? "unknown"}`);
    return NextResponse.json({ ok: true, ...r }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    await recordEvent("error", "daily job: digest", errorText(e));
    await recordEvent("cron", "digest", `failed: ${errorText(e)}`);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
