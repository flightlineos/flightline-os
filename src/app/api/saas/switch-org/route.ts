import { NextResponse, type NextRequest } from "next/server";
import { isDevAuthEnabled } from "@/lib/env";
import { isSameOrigin } from "@/lib/auth/origin";
import { getOrganizationByTenantKey } from "@/lib/saas/store";
import { buildSessionCookies, readSession, signSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Platform-owner tool: moves the owner's session into another school's workspace.
 * Only the owner account may call it; school users are always pinned to their own school.
 */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "BAD_ORIGIN" }, { status: 403 });
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (session.userId !== "dev-owner") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as { tenantKey?: unknown };
  const tenantKey = typeof body.tenantKey === "string" ? body.tenantKey.trim() : "";
  if (!tenantKey) return NextResponse.json({ error: "MISSING_TENANT_KEY" }, { status: 400 });
  const org = await getOrganizationByTenantKey(tenantKey);
  if (!org) return NextResponse.json({ error: "UNKNOWN_SCHOOL" }, { status: 404 });

  const token = await signSession({ ...session, locationId: org.tenantKey });
  const res = NextResponse.json({ ok: true, locationId: org.tenantKey });
  for (const c of buildSessionCookies(token, { devInsecure: isDevAuthEnabled() })) res.headers.append("Set-Cookie", c);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
