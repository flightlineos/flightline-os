import { NextResponse, type NextRequest } from "next/server";
import { appOrigin, isSameOrigin } from "@/lib/auth/origin";
import { HQ_COOKIE } from "@/lib/founder/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const res = NextResponse.redirect(new URL("/hq", appOrigin(req)), 303);
  if (isSameOrigin(req)) res.cookies.set(HQ_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
