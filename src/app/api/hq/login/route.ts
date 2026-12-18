import { NextResponse, type NextRequest } from "next/server";
import { appOrigin, isSameOrigin } from "@/lib/auth/origin";
import { clearFailures, isLockedOut, recordFailure } from "@/lib/auth/rate-limit";
import { env } from "@/lib/env";
import { founderKey } from "@/lib/founder/session";
import { HQ_COOKIE, HQ_TTL_MS, checkFounderPassword, makeHqToken } from "@/lib/founder/token";
import { isDevCookieMode } from "@/lib/session-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Founder dashboard sign-in: POST password → 8-hour signed cookie. Wrong guesses are rate limited per IP. */
export async function POST(req: NextRequest) {
  const to = (q: string) => NextResponse.redirect(new URL(`/hq${q}`, appOrigin(req)), 303);
  if (!isSameOrigin(req)) return to("?error=blocked");
  const k = founderKey();
  if (!k) return to("?error=off");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const lock = `hq:${ip}`;
  if (await isLockedOut(lock)) return to("?error=locked");
  const form = await req.formData().catch(() => null);
  const pw = String(form?.get("password") ?? "");
  if (!pw || pw.length > 500 || !checkFounderPassword(pw, k)) {
    await recordFailure(lock);
    return to("?error=wrong");
  }
  await clearFailures(lock);
  const res = to("");
  res.cookies.set(HQ_COOKIE, makeHqToken(Date.now(), env().SESSION_SECRET, k), {
    httpOnly: true, secure: !isDevCookieMode(), sameSite: "strict", path: "/", maxAge: Math.floor(HQ_TTL_MS / 1000),
  });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
