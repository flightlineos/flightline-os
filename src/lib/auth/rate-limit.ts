import "server-only";
import crypto from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Slows password guessing: after MAX_FAILURES failed attempts for a key within WINDOW_MS, further
 * attempts are refused until the window passes. Counts live in the database (auth_throttle) so
 * every server instance shares them; keys are hashed so no usernames or IPs are stored.
 * If the database is unreachable or not migrated yet, falls back to a per-instance memory count.
 */
const MAX_FAILURES = 8;
const WINDOW_MS = 15 * 60 * 1000;
const memory = new Map<string, { count: number; resetAt: number }>();
const hashKey = (key: string) => crypto.createHash("sha256").update(`fl-throttle:${key}`).digest("hex");

function memLocked(key: string): boolean {
  const e = memory.get(key);
  if (!e) return false;
  if (Date.now() > e.resetAt) {
    memory.delete(key);
    return false;
  }
  return e.count >= MAX_FAILURES;
}

function memFail(key: string): void {
  const now = Date.now();
  const e = memory.get(key);
  if (!e || now > e.resetAt) memory.set(key, { count: 1, resetAt: now + WINDOW_MS });
  else e.count += 1;
  if (memory.size > 10_000) for (const [k, v] of memory) if (now > v.resetAt) memory.delete(k);
}

export async function isLockedOut(key: string): Promise<boolean> {
  if (memLocked(key)) return true;
  try {
    const { data, error } = await createServiceClient()
      .from("auth_throttle").select("failures, reset_at").eq("key", hashKey(key)).maybeSingle();
    if (error || !data) return false;
    return Date.parse(String(data.reset_at)) > Date.now() && Number(data.failures) >= MAX_FAILURES;
  } catch {
    return false;
  }
}

export async function recordFailure(key: string): Promise<void> {
  memFail(key);
  try {
    const { error } = await createServiceClient().rpc("fl_auth_fail", { p_key: hashKey(key), p_window_seconds: WINDOW_MS / 1000 });
    if (error) console.error("[rate-limit] could not record attempt", error.message);
  } catch (e) {
    console.error("[rate-limit] could not record attempt", e);
  }
}

export async function clearFailures(key: string): Promise<void> {
  memory.delete(key);
  try {
    await createServiceClient().from("auth_throttle").delete().eq("key", hashKey(key));
  } catch {}
}
