import "server-only";
import CryptoJS from "crypto-js";
import { z } from "zod";
import { env } from "@/lib/env";
import { AuthError } from "@/lib/auth/errors";

const Id = z.string().regex(/^[A-Za-z0-9_-]{4,64}$/);

const RawPayload = z.object({
  userId: Id,
  companyId: z.string().max(64).optional(),
  role: z.string().max(32).optional(), // GHL role: "admin" | "user"
  type: z.string().max(32).optional(), // "agency" | "account"
  activeLocation: Id.optional(),
  locationId: Id.optional(),
  userName: z.string().max(200).optional(),
  email: z.string().email().optional(),
  userEmail: z.string().email().optional(),
  timestamp: z.union([z.number(), z.string()]).optional(),
});

export type GhlContext = {
  userId: string;
  locationId: string;
  ghlRole: "admin" | "user";
  email?: string;
  name?: string;
  companyId?: string;
};

const MAX_AGE_MS = 5 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 60 * 1000;

function parseTimestampMs(v: number | string): number | null {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1e12 ? n * 1000 : n; // seconds vs ms
}

/**
 * Decrypts the AES payload GHL returns for REQUEST_USER_DATA, validates its shape,
 * and checks freshness when a timestamp is present.
 * Never trusts anything from URL query params.
 */
export function decryptGhlPayload(encrypted: string): GhlContext {
  let json: unknown;
  try {
    const text = CryptoJS.AES.decrypt(encrypted, env().GHL_SHARED_SECRET).toString(CryptoJS.enc.Utf8);
    if (!text) throw new Error("empty plaintext");
    json = JSON.parse(text);
  } catch {
    throw new AuthError("DECRYPT_FAILED", 401);
  }

  const parsed = RawPayload.safeParse(json);
  if (!parsed.success) throw new AuthError("INVALID_PAYLOAD", 400);
  const p = parsed.data;

  const locationId = p.activeLocation ?? p.locationId;
  if (!locationId) throw new AuthError("NO_LOCATION", 400, "No active sub-account in GHL context");

  if (p.timestamp !== undefined) {
    const ts = parseTimestampMs(p.timestamp);
    const now = Date.now();
    if (ts === null || now - ts > MAX_AGE_MS || ts - now > MAX_FUTURE_SKEW_MS) {
      throw new AuthError("STALE_PAYLOAD", 401);
    }
  } else if (env().GHL_REQUIRE_TIMESTAMP) {
    throw new AuthError("STALE_PAYLOAD", 401, "Timestamp required but missing");
  }

  return {
    userId: p.userId,
    locationId,
    ghlRole: p.role?.toLowerCase() === "admin" ? "admin" : "user",
    email: p.email ?? p.userEmail,
    name: p.userName,
    companyId: p.companyId,
  };
}
