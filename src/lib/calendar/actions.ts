"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, invalid, type ActionResult } from "@/lib/actions/common";
import { requireSession } from "@/lib/session";
import { isLockedOut, recordFailure } from "@/lib/auth/rate-limit";
import { createServiceClient } from "@/lib/supabase/service";
import { schoolTimezone } from "@/lib/training/load";
import { normalizeCalendarUrl } from "./safe-fetch";
import { linkBusyCalendar, readBusyCalendar, syncBusyFor, unlinkBusyCalendar } from "./sync";

type Row = Record<string, unknown>;

async function me(locationId: string, userId: string): Promise<Row | null> {
  const { data } = await createServiceClient().from("people").select("id, role, active, calendar_feed_version")
    .eq("ghl_location_id", locationId).eq("ghl_user_id", userId).maybeSingle();
  const p = data as Row | null;
  return p && p.active && (p.role === "cfi" || p.role === "student") ? p : null;
}

/** Turn off the current calendar link (e.g. it was shared by mistake). Calendars subscribed to it stop updating. */
export async function resetMyCalendarLink(): Promise<ActionResult> {
  return guard<object>(async () => {
    const s = await requireSession();
    const p = await me(s.locationId, s.userId);
    if (!p) return fail("NOT_FOUND", "Calendar links are for instructors and students.");
    const { error } = await createServiceClient().from("people").update({ calendar_feed_version: Number(p.calendar_feed_version ?? 1) + 1 })
      .eq("ghl_location_id", s.locationId).eq("id", String(p.id));
    if (error) return fail("DB_ERROR", "Something went wrong. Please try again.");
    revalidatePath("/account");
    return { ok: true };
  });
}

/** Instructor: link an outside calendar. It's read right away, and only saved if it works. */
export async function linkMyBusyCalendar(input: unknown): Promise<ActionResult<{ count: number; events: number }>> {
  return guard<{ count: number; events: number }>(async () => {
    const parsed = z.object({ url: z.string().trim().min(10, "Paste the calendar link").max(2000, "That link is too long") }).safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const s = await requireSession();
    const p = await me(s.locationId, s.userId);
    if (!p || p.role !== "cfi") return fail("FORBIDDEN", "Only instructors can link an outside calendar.");
    const url = normalizeCalendarUrl(parsed.data.url);
    if (!url) return { ok: false, code: "INVALID_INPUT", message: "Use the calendar's https:// or webcal:// link.", fieldErrors: { url: ["Use the calendar's https:// or webcal:// link."] } };
    const key = `calendar-link:${String(p.id)}`;
    if (await isLockedOut(key)) return fail("RATE_LIMITED", "Too many tries. Wait 15 minutes and try again.");
    await recordFailure(key); // counts attempts: 8 per 15 minutes
    let result: Awaited<ReturnType<typeof readBusyCalendar>>;
    try {
      result = await readBusyCalendar(url.toString(), await schoolTimezone(s.locationId));
    } catch (e) {
      return fail("CALENDAR", e instanceof Error ? e.message : "We couldn't read that calendar.");
    }
    await linkBusyCalendar(s.locationId, String(p.id), url.toString(), result.busy);
    revalidatePath("/account");
    revalidatePath("/dispatch");
    return { ok: true, count: result.busy.length, events: result.events };
  });
}

export async function refreshMyBusyCalendar(): Promise<ActionResult<{ count: number }>> {
  return guard<{ count: number }>(async () => {
    const s = await requireSession();
    const p = await me(s.locationId, s.userId);
    if (!p || p.role !== "cfi") return fail("FORBIDDEN", "Only instructors can link an outside calendar.");
    const key = `calendar-link:${String(p.id)}`;
    if (await isLockedOut(key)) return fail("RATE_LIMITED", "Too many tries. Wait 15 minutes and try again.");
    await recordFailure(key);
    const r = await syncBusyFor(s.locationId, String(p.id));
    revalidatePath("/account");
    return r.ok ? { ok: true, count: r.count ?? 0 } : fail("CALENDAR", r.error ?? "We couldn't read that calendar.");
  });
}

export async function unlinkMyBusyCalendar(): Promise<ActionResult> {
  return guard<object>(async () => {
    const s = await requireSession();
    const p = await me(s.locationId, s.userId);
    if (!p || p.role !== "cfi") return fail("FORBIDDEN", "Only instructors can link an outside calendar.");
    await unlinkBusyCalendar(s.locationId, String(p.id));
    revalidatePath("/account");
    revalidatePath("/dispatch");
    return { ok: true };
  });
}
