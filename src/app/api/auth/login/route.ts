import { NextResponse, type NextRequest } from "next/server";
import { isDevAuthEnabled } from "@/lib/env";
import { authenticate } from "@/lib/auth/resolve-identity";
import { normalizeUsername } from "@/lib/auth/password";
import { landingFor, safeNext } from "@/lib/auth/landing";
import { appOrigin, isSameOrigin } from "@/lib/auth/origin";
import { clearFailures, isLockedOut, recordFailure } from "@/lib/auth/rate-limit";
import { buildSessionCookie, signSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function redirectTo(req: NextRequest, path: string, params: Record<string, string> = {}): NextResponse {
  const url = new URL(path, appOrigin(req));
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = NextResponse.redirect(url, 303);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

/** POST username + password (form or JSON). Signs the session cookie and lands the user on their dashboard. */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return redirectTo(req, "/connect", { error: "bad_origin" });

  let body: Record<string, unknown> = {};
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    body = ((await req.json().catch(() => null)) as Record<string, unknown> | null) ?? {};
  } else {
    const form = await req.formData().catch(() => null);
    if (form) body = Object.fromEntries(form.entries());
  }

  const role = body.role === "student" ? "student" : "school";
  const next = safeNext(body.next);
  const username = normalizeUsername(body.username);
  const back = (error: string) =>
    redirectTo(req, "/connect", { error, role, ...(next ? { next } : {}), ...(username ? { u: username } : {}) });

  if (!username || typeof body.password !== "string" || !body.password) return back("invalid_credentials");

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const keys = [`u:${username}`, `ip:${ip}`];
  if (keys.some(isLockedOut)) return back("too_many_attempts");

  let identity: Awaited<ReturnType<typeof authenticate>>;
  try {
    identity = await authenticate(username, body.password);
  } catch (e) {
    console.error("[auth/login] lookup failed", e);
    return back("unavailable");
  }
  if (!identity) {
    keys.forEach(recordFailure);
    return back("invalid_credentials");
  }
  clearFailures(`u:${username}`);

  const token = await signSession({
    userId: identity.userId,
    memberId: identity.memberId,
    locationId: identity.locationId,
    appRole: identity.appRole,
    email: identity.email,
    name: identity.name,
  });

  const landing = landingFor(identity.appRole, next);
  const res = identity.mustChangePassword
    ? redirectTo(req, "/account/password", { first: "1", next: landing })
    : redirectTo(req, landing);
  res.headers.append("Set-Cookie", buildSessionCookie(token, { devInsecure: isDevAuthEnabled() }));
  return res;
}
