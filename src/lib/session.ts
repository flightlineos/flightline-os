import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySessionToken, type AppRole, type Session } from "@/lib/session-token";
import { AuthError } from "@/lib/auth/errors";

export {
  AppRoleSchema,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  buildClearedSessionCookies,
  buildSessionCookie,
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
  const { issuedAt: _issuedAt, ...session } = s;
  return session;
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
  if (!s) redirect(`/connect?next=${encodeURIComponent(currentPath)}`);
  return s;
}
