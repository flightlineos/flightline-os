import { NextResponse, type NextRequest } from "next/server";
import { env, isDevAuthEnabled } from "@/lib/env";
import { normalizeEmail, resolveIdentity } from "@/lib/auth/resolve-identity";
import {
  isLoginEmailConfigured,
  safeNext,
  sendLoginEmail,
  signLoginToken,
  verifyLoginToken,
} from "@/lib/auth/magic-link";
import { buildSessionCookie, signSession, type AppRole } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function homeFor(role: AppRole): string {
  return role === "student" ? "/student" : "/dispatch";
}

function appOrigin(req: NextRequest): string {
  try {
    return new URL(env().APP_URL).origin;
  } catch {
    return req.nextUrl.origin;
  }
}

function toConnect(req: NextRequest, params: Record<string, string>): NextResponse {
  const url = new URL("/connect", appOrigin(req));
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = NextResponse.redirect(url, 303);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

/** The session cookie is SameSite=None, so reject cross-site form posts. */
function isSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  return !origin || origin === appOrigin(req) || origin === req.nextUrl.origin;
}

/**
 * Step 1: POST email (form or JSON). Emails a short-lived sign-in link to active members.
 * Always lands on the same "check your email" screen so it can't be used to enumerate accounts.
 */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return toConnect(req, { error: "bad_origin" });

  let body: Record<string, unknown> = {};
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    body = ((await req.json().catch(() => null)) as Record<string, unknown> | null) ?? {};
  } else {
    const form = await req.formData().catch(() => null);
    if (form) body = Object.fromEntries(form.entries());
  }

  const role = body.role === "student" ? "student" : "school";
  const email = normalizeEmail(body.email);
  const next = safeNext(body.next);
  if (!email) return toConnect(req, { error: "invalid_email", role });

  const identity = await resolveIdentity(email).catch((e) => {
    console.error("[auth/login] resolve failed", e);
    return null;
  });

  const devDirect = isDevAuthEnabled() && !isLoginEmailConfigured();
  if (!isLoginEmailConfigured() && !devDirect) return toConnect(req, { error: "email_unavailable", role });

  if (identity) {
    const token = await signLoginToken(identity.email, next);
    const link = new URL("/api/auth/login", appOrigin(req));
    link.searchParams.set("token", token);
    // Local dev without an email provider: skip the inbox round-trip.
    if (devDirect) {
      const res = NextResponse.redirect(link, 303);
      res.headers.set("Cache-Control", "no-store");
      return res;
    }
    const sent = await sendLoginEmail(identity.email, link.toString(), identity.name);
    if (!sent) console.error("[auth/login] email send failed");
  }

  return toConnect(req, { sent: "1", role });
}

/** Step 2: the emailed link. Verifies the token, re-checks membership, signs the session, redirects. */
export async function GET(req: NextRequest) {
  const claims = await verifyLoginToken(req.nextUrl.searchParams.get("token") ?? "");
  if (!claims) return toConnect(req, { error: "link_expired" });

  const identity = await resolveIdentity(claims.email).catch(() => null);
  if (!identity) return toConnect(req, { error: "not_provisioned" });

  const token = await signSession({
    userId: identity.userId,
    locationId: identity.locationId,
    appRole: identity.appRole,
    email: identity.email,
    name: identity.name,
  });

  const res = NextResponse.redirect(new URL(claims.next ?? homeFor(identity.appRole), appOrigin(req)), 303);
  res.headers.append("Set-Cookie", buildSessionCookie(token, { devInsecure: isDevAuthEnabled() }));
  res.headers.set("Cache-Control", "no-store");
  return res;
}
