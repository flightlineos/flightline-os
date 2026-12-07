import { NextResponse, type NextRequest } from "next/server";
import { resolveIdentity } from "@/lib/auth/resolve-identity";
import {
  SESSION_COOKIE,
  SESSION_REFRESH_AFTER_SECONDS,
  buildClearedSessionCookies,
  buildSessionCookie,
  isDevCookieMode,
  signSession,
  verifySessionToken,
} from "@/lib/session-token";

/**
 * Sliding sessions: once a session is a day old, re-check the account against the SaaS store and
 * re-issue it for another 30 days. Suspended or removed accounts are signed out at that check,
 * and role changes take effect then too.
 */
export async function middleware(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return NextResponse.next();

  const session = await verifySessionToken(token);
  if (!session) return NextResponse.next();

  const ageSeconds = Math.floor(Date.now() / 1000) - session.issuedAt;
  if (ageSeconds < SESSION_REFRESH_AFTER_SECONDS) return NextResponse.next();

  const { issuedAt: _issuedAt, ...renewed } = session;
  // Dev bypass sessions and legacy sessions without an email have nothing to re-check against.
  if (session.email && !session.userId.startsWith("dev-")) {
    let identity: Awaited<ReturnType<typeof resolveIdentity>>;
    try {
      identity = await resolveIdentity(session.email);
    } catch (e) {
      // Transient store/DB failure: keep the current session and retry on a later request.
      console.error("[middleware] session re-check failed", e);
      return NextResponse.next();
    }
    if (!identity) return signOut(req);
    renewed.appRole = identity.appRole;
    renewed.name = identity.name ?? renewed.name;
  }

  const res = NextResponse.next();
  res.headers.append("Set-Cookie", buildSessionCookie(await signSession(renewed), { devInsecure: isDevCookieMode() }));
  return res;
}

/** Drop the cookie from this request (so the page renders signed-out) and from the browser. */
function signOut(req: NextRequest): NextResponse {
  req.cookies.delete(SESSION_COOKIE);
  const headers = new Headers(req.headers);
  headers.set("cookie", req.cookies.toString());
  const res = NextResponse.next({ request: { headers } });
  for (const c of buildClearedSessionCookies()) res.headers.append("Set-Cookie", c);
  return res;
}

export const config = {
  runtime: "nodejs",
  // Auth endpoints set/clear the cookie themselves; static assets never need a session.
  matcher: ["/((?!api/auth/|_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
