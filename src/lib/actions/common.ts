// Shared plumbing for server actions. NOT a "use server" module, so it may export sync helpers and types.
import { after } from "next/server";
import type { z } from "zod";
import { AuthError } from "@/lib/auth/errors";
import { deliverPending } from "@/lib/outbox/deliver";
import type { Session } from "@/lib/session";
import { errorText, recordEvent } from "@/lib/founder/events";

export type Fail = { ok: false; code: string; message: string; fieldErrors?: Record<string, string[]> };
export type ActionResult<T extends object = object> = ({ ok: true } & T) | Fail;

export const STAFF = ["admin", "dispatcher", "cfi"] as const;
export const isStaff = (s: Session) => (STAFF as readonly string[]).includes(s.appRole);

export const fail = (code: string, message: string): Fail => ({ ok: false, code, message });

export function invalid(e: z.ZodError): Fail {
  return {
    ok: false,
    code: "INVALID_INPUT",
    message: "Please check the highlighted fields.",
    fieldErrors: e.flatten().fieldErrors as Record<string, string[]>,
  };
}

/** Wraps an action: auth errors and unexpected errors become results instead of thrown 500s. */
export async function guard<T extends object>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AuthError) {
      return fail(e.code, e.code === "FORBIDDEN" ? "You don't have permission to do that." : "Please sign in again.");
    }
    console.error("[action] failed", e);
    await recordEvent("error", "server action", errorText(e));
    return fail("INTERNAL", "Something went wrong. Please try again.");
  }
}

/** Deliver queued GHL events right after the response goes out; the cron route is the safety net. */
export function scheduleDelivery(locationId: string) {
  try {
    after(async () => {
      try {
        await deliverPending({ locationId, limit: 25 });
      } catch (e) {
        console.error("[outbox] post-response delivery failed", e);
      }
    });
  } catch (e) {
    console.error("[outbox] could not schedule delivery", e);
  }
}
