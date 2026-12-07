import { NextResponse, type NextRequest } from "next/server";
import { appOrigin, isSameOrigin } from "@/lib/auth/origin";
import { buildClearedSessionCookies } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST-only so a cross-site link or image can't sign people out. */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return new NextResponse(null, { status: 403 });
  const res = NextResponse.redirect(new URL("/connect", appOrigin(req)), 303);
  for (const c of buildClearedSessionCookies()) res.headers.append("Set-Cookie", c);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
