import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { env, isDevAuthEnabled } from "@/lib/env";
import { AppRoleSchema, buildSessionCookies, signSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Query = z.object({
  role: AppRoleSchema.default("dispatcher"),
  user: z.string().regex(/^[A-Za-z0-9_-]{4,64}$/).optional(),
  location: z.string().regex(/^[A-Za-z0-9_-]{4,64}$/).optional(),
});

/**
 * Local-only auth bypass:  /api/dev/login?role=student&user=dev-student
 * 404s unless NODE_ENV !== "production" AND ENABLE_DEV_AUTH=true.
 * Creates the same signed session as the email sign-in flow (so RLS/JWT paths are exercised),
 * but with a non-Secure Lax cookie so it works on plain http://localhost outside an iframe.
 * Seed matching people rows with supabase/seed.dev.sql so role/ownership policies line up.
 */
export async function GET(req: NextRequest) {
  if (!isDevAuthEnabled()) return new NextResponse(null, { status: 404 });

  const q = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!q.success) return NextResponse.json({ ok: false, issues: q.error.issues }, { status: 400 });

  const { role } = q.data;
  const token = await signSession({
    userId: q.data.user ?? `dev-${role}`,
    locationId: q.data.location ?? env().DEV_GHL_LOCATION_ID,
    appRole: role,
    email: `${role}@dev.local`,
    name: `Dev ${role}`,
  });

  const res = NextResponse.redirect(new URL("/whoami", req.url), 303);
  for (const c of buildSessionCookies(token, { devInsecure: true })) res.headers.append("Set-Cookie", c);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
