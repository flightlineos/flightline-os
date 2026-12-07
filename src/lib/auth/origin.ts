import "server-only";
import type { NextRequest } from "next/server";
import { env } from "@/lib/env";

/** Canonical public origin (APP_URL), falling back to the request's own origin. */
export function appOrigin(req: NextRequest): string {
  try {
    return new URL(env().APP_URL).origin;
  } catch {
    return req.nextUrl.origin;
  }
}

/** The session cookie is SameSite=None, so state-changing endpoints reject cross-site callers. */
export function isSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  return !origin || origin === appOrigin(req) || origin === req.nextUrl.origin;
}
