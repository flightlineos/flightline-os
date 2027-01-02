import type { AppRole } from "@/lib/session";

/** Only same-site relative paths; blocks open redirects like //evil.com or https://evil.com. */
export function safeNext(v: unknown): string | null {
  return typeof v === "string" && /^\/(?!\/)[\w\-./?=&%]*$/.test(v) ? v : null;
}

export function homeFor(role: AppRole): string {
  return role === "student" ? "/student" : role === "admin" ? "/dashboard" : "/dispatch";
}

const STUDENT_PATHS = ["/", "/student", "/my-flights", "/squawks", "/account", "/receipt", "/pay"];
const STAFF_ONLY_FOR_MANAGERS = ["/team", "/billing"];
const NEVER_LAND = ["/connect", "/api/"];

function matches(path: string, base: string): boolean {
  if (base === "/") return path === "/" || path.startsWith("/?");
  return path === base || path.startsWith(base + "/") || path.startsWith(base + "?");
}

/** Whether a role can actually use the page at `path` (so we never land someone on a dead end). */
export function canLand(role: AppRole, path: string): boolean {
  if (NEVER_LAND.some((p) => path.startsWith(p))) return false;
  if (role === "student") return STUDENT_PATHS.some((p) => matches(path, p));
  if (matches(path, "/student")) return false;
  if (matches(path, "/dashboard")) return role === "admin";
  if (STAFF_ONLY_FOR_MANAGERS.some((p) => matches(path, p))) return role === "admin" || role === "dispatcher";
  return true;
}

/** Where to send a user after sign-in: the requested page if their role can use it, else their home. */
export function landingFor(role: AppRole, next: unknown): string {
  const path = safeNext(next);
  return path && canLand(role, path) ? path : homeFor(role);
}
