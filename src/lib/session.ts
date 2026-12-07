import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { env } from "@/lib/env";
import { AuthError } from "@/lib/auth/errors";

export const AppRoleSchema = z.enum(["admin", "dispatcher", "cfi", "student"]);
export type AppRole = z.infer<typeof AppRoleSchema>;

export type Session = {
  userId: string; // people.ghl_user_id when linked, else organization member id
  locationId: string; // organization tenant key (ghl_location_id column)
  appRole: AppRole;
  email?: string;
  name?: string;
};

const SESSION_TTL = "8h";
export const SESSION_TTL_SECONDS = 8 * 60 * 60;
const ISSUER = "flightline";

// __Host- prefix: Secure, Path=/, no Domain. Plain name in dev so http://localhost works.
export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-fl_session" : "fl_session";

const Claims = z.object({
  sub: z.string().min(1),
  loc: z.string().min(1),
  role: AppRoleSchema,
  email: z.string().optional(),
  name: z.string().optional(),
});

const key = () => new TextEncoder().encode(env().SESSION_SECRET);

export async function signSession(s: Session): Promise<string> {
  return new SignJWT({ loc: s.locationId, role: s.appRole, email: s.email, name: s.name })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(s.userId)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(SESSION_TTL)
    .sign(key());
}

/**
 * Set-Cookie header value. Built by hand so the `Partitioned` (CHIPS) attribute is
 * always emitted regardless of Next.js cookie-option typings.
 * Production: HttpOnly; Secure; SameSite=None; Partitioned (still works when iframed).
 * devInsecure (dev bypass only): SameSite=Lax, no Secure, so plain http://localhost works.
 */
export function buildSessionCookie(token: string, opts: { devInsecure?: boolean } = {}): string {
  const base = `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Max-Age=${SESSION_TTL_SECONDS}`;
  return opts.devInsecure ? `${base}; SameSite=Lax` : `${base}; Secure; SameSite=None; Partitioned`;
}

/**
 * Set-Cookie values that delete the session. Both variants are emitted because the cookie may have been
 * set Partitioned (production) or Lax (dev), and browsers store those separately.
 */
export function buildClearedSessionCookies(): string[] {
  const base = `${SESSION_COOKIE}=; Path=/; HttpOnly; Max-Age=0`;
  return [`${base}; Secure; SameSite=None; Partitioned`, `${base}; Secure; SameSite=None`, `${base}; SameSite=Lax`];
}

export async function readSession(): Promise<Session | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: ISSUER, algorithms: ["HS256"] });
    const c = Claims.parse(payload);
    return { userId: c.sub, locationId: c.loc, appRole: c.role, email: c.email, name: c.name };
  } catch {
    return null;
  }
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
