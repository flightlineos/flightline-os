import "server-only";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/service";
import { buildFeed, type FeedFlight } from "./feed";
import { makeFeedToken, readFeedToken } from "./token";

type Row = Record<string, unknown>;
const DAY = 86_400_000;

const base = () => env().APP_URL.replace(/\/+$/, "");
export const feedUrlFor = (personId: string, version: number) => `${base()}/api/calendar/${makeFeedToken(personId, version, env().SESSION_SECRET)}.ics`;

export type MyCalendar = {
  personId: string;
  role: "cfi" | "student";
  feedUrl: string;
  busyLinked: boolean;
  busySyncedAt: string | null;
  busyError: string | null;
  busyUpcoming: number;
};

/** The signed-in person's calendar settings, or null for people without flights (admins, dispatchers). */
export async function loadMyCalendar(locationId: string, userId: string): Promise<MyCalendar | null> {
  const svc = createServiceClient();
  const { data } = await svc.from("people").select("id, role, active, calendar_feed_version, busy_calendar_url, busy_synced_at, busy_sync_error")
    .eq("ghl_location_id", locationId).eq("ghl_user_id", userId).maybeSingle();
  const p = data as Row | null;
  if (!p || !p.active || (p.role !== "cfi" && p.role !== "student")) return null;
  const id = String(p.id);
  let busyUpcoming = 0;
  if (p.busy_calendar_url) {
    const { count } = await svc.from("calendar_busy").select("id", { count: "exact", head: true }).eq("ghl_location_id", locationId).eq("person_id", id)
      .gt("end_time", new Date().toISOString()).lt("start_time", new Date(Date.now() + 14 * DAY).toISOString());
    busyUpcoming = count ?? 0;
  }
  return {
    personId: id, role: p.role as "cfi" | "student", feedUrl: feedUrlFor(id, Number(p.calendar_feed_version ?? 1)),
    busyLinked: !!p.busy_calendar_url, busySyncedAt: (p.busy_synced_at as string | null) ?? null, busyError: (p.busy_sync_error as string | null) ?? null, busyUpcoming,
  };
}

/** The .ics for a calendar link, or null if the link is bad, turned off, or the person is gone. */
export async function loadFeed(token: string): Promise<string | null> {
  const t = readFeedToken(token, env().SESSION_SECRET);
  if (!t) return null;
  const svc = createServiceClient();
  const { data } = await svc.from("people").select("id, ghl_location_id, role, active, calendar_feed_version").eq("id", t.personId).maybeSingle();
  const p = data as Row | null;
  if (!p || !p.active || Number(p.calendar_feed_version ?? 1) !== t.version || (p.role !== "cfi" && p.role !== "student")) return null;
  const loc = String(p.ghl_location_id);
  const isCfi = p.role === "cfi";
  const [org, rs] = await Promise.all([
    svc.from("organizations").select("name, home_icao").eq("tenant_key", loc).maybeSingle(),
    svc.from("reservations").select("id, start_time, end_time, status, flight_type, aircraft_id, cfi_id, student_id, weather_hold")
      .eq("ghl_location_id", loc).eq(isCfi ? "cfi_id" : "student_id", t.personId).in("status", ["booked", "checked_in"])
      .gte("start_time", new Date(Date.now() - 60 * DAY).toISOString()).lte("start_time", new Date(Date.now() + 365 * DAY).toISOString())
      .order("start_time").limit(1500),
  ]);
  const rows = (rs.data ?? []) as Row[];
  const acIds = [...new Set(rows.map((r) => r.aircraft_id).filter(Boolean).map(String))];
  const otherIds = [...new Set(rows.map((r) => (isCfi ? r.student_id : r.cfi_id)).filter(Boolean).map(String))];
  const [ac, others] = await Promise.all([
    acIds.length ? svc.from("aircraft").select("id, tail_number").eq("ghl_location_id", loc).in("id", acIds) : Promise.resolve({ data: [] }),
    otherIds.length ? svc.from("people").select("id, full_name").eq("ghl_location_id", loc).in("id", otherIds) : Promise.resolve({ data: [] }),
  ]);
  const tail = new Map(((ac.data ?? []) as Row[]).map((a) => [String(a.id), String(a.tail_number)]));
  const name = new Map(((others.data ?? []) as Row[]).map((o) => [String(o.id), String(o.full_name)]));
  const flights: FeedFlight[] = rows.map((r) => {
    const other = isCfi ? r.student_id : r.cfi_id;
    return {
      id: String(r.id), startMs: Date.parse(String(r.start_time)), endMs: Date.parse(String(r.end_time)),
      status: r.status === "checked_in" ? "checked_in" : "booked", flightType: String(r.flight_type),
      tail: r.aircraft_id ? tail.get(String(r.aircraft_id)) ?? null : null,
      otherName: other ? name.get(String(other)) ?? null : null, otherRole: isCfi ? "student" : "instructor", weatherHold: !!r.weather_hold,
    };
  });
  const o = org.data as Row | null;
  const school = String(o?.name ?? "Flight school");
  return buildFeed({ calendarName: `${school} · Flightline`, schoolName: school, location: (o?.home_icao as string | null) ?? null, appUrl: `${base()}/`, flights });
}
