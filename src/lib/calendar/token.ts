// Private calendar links: /api/calendar/<personId>.<version>.<signature>.ics, signed with a key derived from
// SESSION_SECRET (nothing secret is stored). Bumping people.calendar_feed_version turns old links off.
import crypto from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sign(personId: string, version: number, secret: string): string {
  const key = crypto.createHmac("sha256", secret).update("flightline:calendar-feed:v1").digest();
  return crypto.createHmac("sha256", key).update(`${personId.toLowerCase()}.${version}`).digest("base64url");
}

export function makeFeedToken(personId: string, version: number, secret: string): string {
  return `${personId.toLowerCase()}.${version}.${sign(personId, version, secret)}`;
}

/** The person and link version, or null if the token is malformed or the signature is wrong. */
export function readFeedToken(token: string, secret: string): { personId: string; version: number } | null {
  const m = /^([0-9a-f-]{36})\.(\d{1,7})\.([A-Za-z0-9_-]{43})(?:\.ics)?$/.exec(token ?? "");
  if (!m || !UUID.test(m[1])) return null;
  const version = Number(m[2]);
  const expected = Buffer.from(sign(m[1], version, secret));
  const given = Buffer.from(m[3]);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  return { personId: m[1].toLowerCase(), version };
}
