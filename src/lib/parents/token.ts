// Parent links: /parent/<personId>.<version>.<signature>. Signed with a key derived from SESSION_SECRET,
// so nothing secret is stored and any email can include the link. Pure apart from the secret.
import crypto from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function key(secret: string): Buffer {
  return crypto.createHmac("sha256", secret).update("flightline:parent-link:v1").digest();
}

function sign(personId: string, version: number, secret: string): string {
  return crypto.createHmac("sha256", key(secret)).update(`${personId.toLowerCase()}.${version}`).digest("base64url");
}

export function makeParentToken(personId: string, version: number, secret: string): string {
  return `${personId.toLowerCase()}.${version}.${sign(personId, version, secret)}`;
}

/** The person and link version a token is for, or null if it's malformed or the signature is wrong. */
export function readParentToken(token: string, secret: string): { personId: string; version: number } | null {
  const m = /^([0-9a-f-]{36})\.(\d{1,7})\.([A-Za-z0-9_-]{43})$/.exec(token ?? "");
  if (!m || !UUID.test(m[1])) return null;
  const version = Number(m[2]);
  const expected = Buffer.from(sign(m[1], version, secret));
  const given = Buffer.from(m[3]);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  return { personId: m[1].toLowerCase(), version };
}
