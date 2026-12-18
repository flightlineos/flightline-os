// Founder dashboard (/hq) sign-in. Pure: no env reads, so it's testable.
// The cookie is "<expiresMs>.<signature>", signed with a key derived from SESSION_SECRET and the founder password,
// so changing FOUNDER_KEY in Vercel signs every open founder session out.
import crypto from "node:crypto";

export const HQ_COOKIE = "fl_hq";
export const HQ_TTL_MS = 8 * 3600e3;
export const MIN_FOUNDER_KEY = 20;

function key(sessionSecret: string, founderKey: string): Buffer {
  const k = crypto.createHash("sha256").update(founderKey).digest("hex");
  return crypto.createHmac("sha256", sessionSecret).update(`flightline:hq:v1:${k}`).digest();
}

function sign(exp: number, sessionSecret: string, founderKey: string): string {
  return crypto.createHmac("sha256", key(sessionSecret, founderKey)).update(`hq.${exp}`).digest("base64url");
}

function same(a: string, b: string): boolean {
  const x = crypto.createHash("sha256").update(a).digest();
  const y = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(x, y);
}

/** Is the founder password usable at all (set and long enough)? */
export function founderKeyOk(founderKey: string | undefined): founderKey is string {
  return typeof founderKey === "string" && founderKey.length >= MIN_FOUNDER_KEY;
}

/** Constant-time password check. */
export function checkFounderPassword(given: string, founderKey: string): boolean {
  return same(given, founderKey);
}

export function makeHqToken(nowMs: number, sessionSecret: string, founderKey: string): string {
  const exp = nowMs + HQ_TTL_MS;
  return `${exp}.${sign(exp, sessionSecret, founderKey)}`;
}

export function readHqToken(token: string | undefined, nowMs: number, sessionSecret: string, founderKey: string): boolean {
  const m = /^(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(token ?? "");
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > nowMs) || exp > nowMs + HQ_TTL_MS) return false;
  return same(m[2], sign(exp, sessionSecret, founderKey));
}
