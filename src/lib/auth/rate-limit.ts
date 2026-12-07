import "server-only";

/**
 * Slows password guessing: after MAX_FAILURES failed sign-ins for a key within WINDOW_MS, further
 * attempts are refused until the window passes. In-memory, so on serverless each instance keeps its
 * own count; this is a speed bump, with scrypt's cost as the other half of the defense.
 */
const MAX_FAILURES = 8;
const WINDOW_MS = 15 * 60 * 1000;
const failures = new Map<string, { count: number; resetAt: number }>();

export function isLockedOut(key: string): boolean {
  const entry = failures.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    failures.delete(key);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

export function recordFailure(key: string): void {
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || now > entry.resetAt) failures.set(key, { count: 1, resetAt: now + WINDOW_MS });
  else entry.count += 1;
  if (failures.size > 10_000) {
    for (const [k, v] of failures) if (now > v.resetAt) failures.delete(k);
  }
}

export function clearFailures(key: string): void {
  failures.delete(key);
}
