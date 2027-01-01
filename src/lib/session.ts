import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, verifySessionToken, type AppRole, type Session } from "@/lib/session-token";
import { AuthError } from "@/lib/auth/errors";
import { checkMemberSession } from "@/lib/auth/live";
import type { AccessBlock } from "@/lib/saas/access";

// One check per request, however many components read the session.
const liveCheck = cache(checkMemberSession);

export {
  AppRoleSchema,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  buildClearedSessionCookies,
  buildSessionCookies,
  signSession,
  type AppRole,
  type Session,
} from "@/lib/session-token";

export async function readSession(): Promise<Session | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const s = await verifySessionToken(token);
  if (!s) return null;
  const { issuedAt, ...session } = s;
  if (session.memberId) {
    const live = await liveCheck(session.memberId, issuedAt);
    // A school that isn't active counts as signed out everywhere; only /activate looks further.
    if (live.status === "revoked" || live.status === "blocked") return null;
    if (live.status === "ok") {
      session.appRole = live.role;
      session.name = live.name ?? session.name;
    }
  }
  return session;
}

/** A valid sign-in whose school hasn't finished signing up or has canceled. For /activate only. */
export async function readBlockedSession(): Promise<{ session: Session; reason: AccessBlock } | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const s = token ? await verifySessionToken(token) : null;
  if (!s?.memberId) return null;
  const { issuedAt, ...session } = s;
  const live = await liveCheck(s.memberId, issuedAt);
  if (live.status !== "blocked") return null;
  return { session: { ...session, appRole: live.role, name: live.name ?? session.name }, reason: live.reason };
}

/** For Server Actions and Route Handlers: throws AuthError (401). */
export async function requireSession(): Promise<Session> {
  const s = await readSession();
  if (!s) throw new AuthError("UNAUTHENTICATED", 401);
  return s;
}

export async function requireRole(...roles: AppRole[]): Promise<Session> {
  const s = await requireSession();
  if (!roles.includes(s.appRole)) throw new AuthError("FORBIDDEN", 403);
  return s;
}

/**
 * For Server Component pages: redirects to the sign-in screen when there is no session.
 * Layouts are NOT an auth boundary (they render in parallel with pages), so every page calls this.
 */
export async function requirePageSession(currentPath: string): Promise<Session> {
  const s = await readSession();
  if (!s && (await readBlockedSession())) redirect("/activate");
  if (!s) redirect(`/connect?next=${encodeURIComponent(currentPath)}`);
  return s;
}

/**
 * Re-issues the current user's cookie (from a Server Action), e.g. after they change their own
 * password: the change signs out every other device, and this keeps this one signed in.
 */
export async function reissueSessionCookie(session: Session): Promise<void> {
  const token = await signSession(session);
  const dev = process.env.NODE_ENV !== "production";
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, secure: !dev, sameSite: "lax", path: "/", maxAge: SESSION_TTL_SECONDS });
}
