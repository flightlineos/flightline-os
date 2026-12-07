import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { env } from "@/lib/env";

const ISSUER = "flightline";
const AUDIENCE = "fl-login";
export const LOGIN_LINK_TTL_MINUTES = 15;

const key = () => new TextEncoder().encode(env().SESSION_SECRET);

/** Only same-site relative paths; blocks open redirects like //evil.com or https://evil.com. */
export function safeNext(v: unknown): string | null {
  return typeof v === "string" && /^\/(?!\/)[\w\-./?=&%]*$/.test(v) ? v : null;
}

export async function signLoginToken(email: string, next: string | null): Promise<string> {
  return new SignJWT(next ? { next } : {})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(email)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${LOGIN_LINK_TTL_MINUTES}m`)
    .sign(key());
}

const Claims = z.object({ sub: z.string().email(), next: z.string().optional() });

export async function verifyLoginToken(token: string): Promise<{ email: string; next: string | null } | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"] });
    const c = Claims.parse(payload);
    return { email: c.sub, next: safeNext(c.next) };
  } catch {
    return null;
  }
}

export function isLoginEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export async function sendLoginEmail(to: string, link: string, name?: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;
  const from = process.env.RESEND_FROM_EMAIL || "dispatch@flightlineos.com";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      subject: "Your FlightLine OS sign-in link",
      text: [
        `Hi${name ? ` ${name}` : ""},`,
        "",
        "Use this link to sign in to FlightLine OS:",
        link,
        "",
        `The link expires in ${LOGIN_LINK_TTL_MINUTES} minutes. If you didn't request it, you can ignore this email.`,
      ].join("\n"),
    }),
  }).catch(() => null);
  return Boolean(res?.ok);
}
