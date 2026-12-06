import "server-only";
import { NextResponse } from "next/server";

export type AuthErrorCode =
  | "DECRYPT_FAILED"
  | "INVALID_PAYLOAD"
  | "STALE_PAYLOAD"
  | "NO_LOCATION"
  | "NOT_PROVISIONED"
  | "BAD_ORIGIN"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "DB_ERROR";

export class AuthError extends Error {
  constructor(
    public code: AuthErrorCode,
    public status: number = 401,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "AuthError";
  }
}

/** Only the stable code goes to the client; details stay in server logs. */
export function authErrorResponse(e: unknown): NextResponse {
  if (e instanceof AuthError) {
    if (e.status >= 500) console.error("[auth]", e.code, e.message);
    return NextResponse.json({ ok: false, code: e.code }, { status: e.status, headers: { "Cache-Control": "no-store" } });
  }
  console.error("[auth] unexpected", e);
  return NextResponse.json({ ok: false, code: "INTERNAL" }, { status: 500, headers: { "Cache-Control": "no-store" } });
}
