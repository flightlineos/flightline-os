// Runtime-neutral session token + cookie helpers (no next/headers, no server-only) so middleware can use them.
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";

export const AppRoleSchema = z.enum(["admin", "dispatcher", "cfi", "student"]);
export type AppRole = z.infer<typeof AppRoleSchema>;

export type Session = {
  userId: string; // people.ghl_user_id when linked, else organization member id
  locationId: string; // organization tenant key (ghl_location_id column)
  appRole: AppRole;
  email?: string;
  name?: string;
  /** Organization member id; lets middleware re-check the account. Absent on dev-bypass sessions. */
  memberId?: string;
};

/** Sessions expire after 30 days without use; middleware re-issues them at most once a day while active. */
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_REFRESH_AFTER_SECONDS = 24 * 60 * 60;
const ISSUER = "flightline";

// __Host- prefix: Secure, Path=/, no Domain. Plain name in dev so http://localhost works.
export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-fl_session" : "fl_session";

const Claims = z.object({
  sub: z.string().min(1),
  loc: z.string().min(1),
  role: AppRoleSchema,
  email: z.string().optional(),
  name: z.string().optional(),
  mid: z.string().optional(),
  iat: z.number(),
});

function key(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("Invalid or missing environment variables: SESSION_SECRET");
  return new TextEncoder().encode(secret);
}

export async function signSession(s: Session): Promise<string> {
  return new SignJWT({ loc: s.locationId, role: s.appRole, email: s.email, name: s.name, mid: s.memberId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(s.userId)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(key());
}

export async function verifySessionToken(token: string): Promise<(Session & { issuedAt: number }) | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: ISSUER, algorithms: ["HS256"] });
    const c = Claims.parse(payload);
    return { userId: c.sub, locationId: c.loc, appRole: c.role, email: c.email, name: c.name, memberId: c.mid, issuedAt: c.iat };
  } catch {
    return null;
  }
}

/**
 * Set-Cookie header values for a new session. SameSite=Lax: the browser never attaches the cookie
 * to requests started by other sites (no embedding, no cross-site form posts).
 * The first value deletes the old iframe-era Partitioned cookie, which browsers store separately
 * and which would otherwise keep being sent alongside the new one.
 * devInsecure (dev bypass only): no Secure, so plain http://localhost works.
 */
export function buildSessionCookies(token: string, opts: { devInsecure?: boolean } = {}): string[] {
  const base = `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Max-Age=${SESSION_TTL_SECONDS}; SameSite=Lax`;
  if (opts.devInsecure) return [base];
  return [`${SESSION_COOKIE}=; Path=/; HttpOnly; Max-Age=0; Secure; SameSite=None; Partitioned`, `${base}; Secure`];
}

/**
 * Set-Cookie values that delete the session, in every flavor it may have been stored as
 * (old Partitioned production cookies are kept separately by browsers).
 */
export function buildClearedSessionCookies(): string[] {
  const base = `${SESSION_COOKIE}=; Path=/; HttpOnly; Max-Age=0`;
  return [`${base}; Secure; SameSite=None; Partitioned`, `${base}; Secure; SameSite=Lax`, `${base}; SameSite=Lax`];
}

/** Dev sessions use the dev cookie flavor; everything else matches production. */
export function isDevCookieMode(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.ENABLE_DEV_AUTH === "true";
}
