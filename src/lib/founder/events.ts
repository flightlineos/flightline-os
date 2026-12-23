import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

export type EventKind = "error" | "email_failed" | "cron" | "stripe" | "plan";

/**
 * Records an app error, failed email, scheduled-job run, Stripe webhook delivery or plan change for the founder dashboard. Never throws.
 * Only the live site records (local development shares the database), unless HQ_RECORD_EVENTS=1.
 */
export async function recordEvent(kind: EventKind, source: string, message: string): Promise<void> {
  if (process.env.VERCEL_ENV !== "production" && process.env.HQ_RECORD_EVENTS !== "1") return;
  try {
    const { error } = await createServiceClient().from("system_events").insert({
      kind, source: source.slice(0, 120), message: (message || "(no message)").replace(/\s+/g, " ").slice(0, 1000),
    });
    if (error) console.error("[events] not recorded", error.message);
  } catch (e) {
    console.error("[events] not recorded", e);
  }
}

export const errorText = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));
