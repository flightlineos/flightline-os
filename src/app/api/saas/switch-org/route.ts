import { NextResponse } from "next/server";
import { buildSessionCookie, readSession, SESSION_COOKIE, signSession } from "@/lib/session";

export async function POST(req: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { tenantKey?: string };
  const tenantKey = typeof body.tenantKey === "string" ? body.tenantKey.trim() : "";
  if (!tenantKey) return NextResponse.json({ error: "MISSING_TENANT_KEY" }, { status: 400 });
  const token = await signSession({ ...session, locationId: tenantKey });
  const devInsecure = process.env.NODE_ENV !== "production" && new URL(req.url).protocol === "http:";
  const res = NextResponse.json({ ok: true, locationId: tenantKey });
  res.headers.set("Set-Cookie", buildSessionCookie(token, { devInsecure }) || `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax`);
  return res;
}
