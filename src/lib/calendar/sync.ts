import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { schoolTimezone } from "@/lib/training/load";
import { parseBusy, type BusyRange } from "./ics-parse";
import { fetchCalendarText } from "./safe-fetch";

type Row = Record<string, unknown>;
const DAY = 86_400_000;
/** How far ahead outside busy time is read. */
export const BUSY_DAYS_AHEAD = 60;

/** Reads a calendar link and returns its busy times (throws with a message fit to show the user). */
export async function readBusyCalendar(url: string, timezone: string, nowMs = Date.now()): Promise<{ busy: BusyRange[]; events: number }> {
  const text = await fetchCalendarText(url);
  return parseBusy(text, nowMs - DAY, nowMs + BUSY_DAYS_AHEAD * DAY, timezone);
}

async function replaceBusy(locationId: string, personId: string, busy: BusyRange[]): Promise<void> {
  const svc = createServiceClient();
  const del = await svc.from("calendar_busy").delete().eq("ghl_location_id", locationId).eq("person_id", personId);
  if (del.error) throw new Error(del.error.message);
  for (let i = 0; i < busy.length; i += 500) {
    const rows = busy.slice(i, i + 500).map((b) => ({ ghl_location_id: locationId, person_id: personId, start_time: new Date(b.startMs).toISOString(), end_time: new Date(b.endMs).toISOString() }));
    const ins = await svc.from("calendar_busy").insert(rows);
    if (ins.error) throw new Error(ins.error.message);
  }
}

/**
 * Re-reads one person's outside calendar. On failure the busy times already saved are kept (a calendar
 * server being down for an hour shouldn't open up the instructor's whole week) and the error is recorded.
 */
export async function syncBusyFor(locationId: string, personId: string): Promise<{ ok: boolean; count?: number; error?: string }> {
  const svc = createServiceClient();
  const { data } = await svc.from("people").select("busy_calendar_url").eq("ghl_location_id", locationId).eq("id", personId).maybeSingle();
  const url = (data as Row | null)?.busy_calendar_url as string | null;
  if (!url) return { ok: false, error: "No calendar linked." };
  try {
    const { busy } = await readBusyCalendar(url, await schoolTimezone(locationId));
    await replaceBusy(locationId, personId, busy);
    await svc.from("people").update({ busy_synced_at: new Date().toISOString(), busy_sync_error: null }).eq("ghl_location_id", locationId).eq("id", personId);
    return { ok: true, count: busy.length };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : "Couldn't read the calendar.").slice(0, 300);
    console.error("[calendar] sync failed", personId, msg);
    await svc.from("people").update({ busy_sync_error: msg, busy_synced_at: new Date().toISOString() }).eq("ghl_location_id", locationId).eq("id", personId);
    return { ok: false, error: msg };
  }
}

/** Save a person's link (after it was read successfully) with the busy times it gave. */
export async function linkBusyCalendar(locationId: string, personId: string, url: string, busy: BusyRange[]): Promise<void> {
  await replaceBusy(locationId, personId, busy);
  const { error } = await createServiceClient().from("people")
    .update({ busy_calendar_url: url, busy_synced_at: new Date().toISOString(), busy_sync_error: null })
    .eq("ghl_location_id", locationId).eq("id", personId);
  if (error) throw new Error(error.message);
}

export async function unlinkBusyCalendar(locationId: string, personId: string): Promise<void> {
  const svc = createServiceClient();
  await svc.from("calendar_busy").delete().eq("ghl_location_id", locationId).eq("person_id", personId);
  const { error } = await svc.from("people").update({ busy_calendar_url: null, busy_synced_at: null, busy_sync_error: null }).eq("ghl_location_id", locationId).eq("id", personId);
  if (error) throw new Error(error.message);
}

/** Refresh linked calendars not read in the last `maxAgeMin` minutes (one school, or every school). Never throws. */
export async function refreshStaleBusy(opts: { locationId?: string; maxAgeMin: number; limit: number; deadlineMs?: number }): Promise<number> {
  try {
    let q = createServiceClient().from("people").select("id, ghl_location_id")
      .not("busy_calendar_url", "is", null).eq("active", true)
      .or(`busy_synced_at.is.null,busy_synced_at.lt.${new Date(Date.now() - opts.maxAgeMin * 60_000).toISOString()}`)
      .order("busy_synced_at", { ascending: true, nullsFirst: true }).limit(opts.limit);
    if (opts.locationId) q = q.eq("ghl_location_id", opts.locationId);
    const { data, error } = await q;
    if (error) { console.error("[calendar] stale read failed", error.message); return 0; }
    let n = 0;
    for (const r of (data ?? []) as Row[]) {
      if (opts.deadlineMs && Date.now() > opts.deadlineMs) break;
      await syncBusyFor(String(r.ghl_location_id), String(r.id));
      n++;
    }
    return n;
  } catch (e) {
    console.error("[calendar] refresh failed", e);
    return 0;
  }
}

/** Saved outside busy times for these people that overlap [fromMs, toMs). Never throws. */
export async function loadBusy(locationId: string, personIds: string[], fromMs: number, toMs: number): Promise<Record<string, BusyRange[]>> {
  const out: Record<string, BusyRange[]> = {};
  if (personIds.length === 0) return out;
  const { data, error } = await createServiceClient().from("calendar_busy").select("person_id, start_time, end_time")
    .eq("ghl_location_id", locationId).in("person_id", personIds)
    .lt("start_time", new Date(toMs).toISOString()).gt("end_time", new Date(fromMs).toISOString()).order("start_time").limit(5000);
  if (error) { console.error("[calendar] busy read failed", error.message); return out; }
  for (const r of (data ?? []) as Row[]) (out[String(r.person_id)] ??= []).push({ startMs: Date.parse(String(r.start_time)), endMs: Date.parse(String(r.end_time)) });
  return out;
}

/** True if the instructor's outside calendar has them busy for any part of this time. Fails open (false). */
export async function cfiBusyDuring(locationId: string, cfiId: string, startIso: string, endIso: string): Promise<boolean> {
  try {
    const b = await loadBusy(locationId, [cfiId], Date.parse(startIso), Date.parse(endIso));
    return (b[cfiId]?.length ?? 0) > 0;
  } catch {
    return false;
  }
}
