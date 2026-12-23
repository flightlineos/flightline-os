"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, invalid, STAFF, type ActionResult } from "@/lib/actions/common";
import { requireRole } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";
import { CERT_KEYS } from "./progress";

type Row = Record<string, unknown>;
const tenth = (v: number) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-6;
const hrs = (max: number) => z.number().min(0).max(max).refine(tenth, "Use tenths of an hour");
const count = (max: number) => z.number().int().min(0).max(max);

const FlightTimeInput = z.object({
  reservationId: z.string().uuid(),
  xc: hrs(24).default(0),
  night: hrs(24).default(0),
  instrument: hrs(24).default(0),
  nightLandings: count(99).default(0),
  toweredLandings: count(99).default(0),
  nightXc100: z.boolean().default(false),
  longSoloXc: z.boolean().default(false),
});

/** Cross-country / night / instrument time and landings for one checked-in flight. Staff only. */
export async function saveFlightTime(input: unknown): Promise<ActionResult> {
  return guard<object>(async () => {
    const parsed = FlightTimeInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const session = await requireRole(...STAFF);
    const loc = session.locationId;
    const svc = createServiceClient();
    const [{ data: res }, { data: ci }] = await Promise.all([
      svc.from("reservations").select("student_id, status, flight_type").eq("id", v.reservationId).eq("ghl_location_id", loc).maybeSingle(),
      svc.from("checkins").select("hobbs_start, hobbs_end").eq("reservation_id", v.reservationId).eq("ghl_location_id", loc).maybeSingle(),
    ]);
    const r = res as Row | null;
    if (!r) return fail("RESERVATION_NOT_FOUND", "That flight wasn't found.");
    if (r.status !== "checked_in") return fail("NOT_CHECKED_IN", "Check the flight in first.");
    if (r.flight_type !== "dual" && r.flight_type !== "solo") return fail("INVALID_INPUT", "Flight time is only logged for airplane flights.");
    const c = ci as Row | null;
    const hobbs = c && c.hobbs_end !== null && c.hobbs_start !== null ? Math.round((Number(c.hobbs_end) - Number(c.hobbs_start)) * 10) / 10 : null;
    if (hobbs !== null) {
      const over: Record<string, string[]> = {};
      for (const k of ["xc", "night", "instrument"] as const) if (v[k] > hobbs + 1e-6) over[k] = [`Can't be more than the flight's ${hobbs.toFixed(1)} Hobbs hours`];
      if (Object.keys(over).length) return { ok: false, code: "INVALID_INPUT", message: `That's more than the ${hobbs.toFixed(1)} hours flown.`, fieldErrors: over };
    }
    const solo = r.flight_type === "solo";
    const { error } = await svc.from("flight_times").upsert({
      ghl_location_id: loc, reservation_id: v.reservationId, student_id: String(r.student_id),
      xc_hours: v.xc, night_hours: solo ? 0 : v.night, instrument_hours: solo ? 0 : v.instrument,
      night_landings: solo ? 0 : v.nightLandings, towered_landings: solo ? v.toweredLandings : 0,
      night_xc_100nm: !solo && v.nightXc100, long_solo_xc: solo && v.longSoloXc,
      updated_by: session.userId, updated_at: new Date().toISOString(),
    }, { onConflict: "reservation_id" });
    if (error) {
      console.error("[training] save flight time failed", error.message);
      return fail("DB_ERROR", "Something went wrong. Please try again.");
    }
    revalidatePath("/training");
    return { ok: true };
  });
}

const PriorInput = z.object({
  studentId: z.string().uuid(),
  total: hrs(9999), dual: hrs(9999), solo: hrs(9999), xcDual: hrs(9999), nightDual: hrs(9999), instrument: hrs(9999), soloXc: hrs(9999),
  nightLandings: count(999), toweredLandings: count(999), nightXc100: z.boolean(), longSoloXc: z.boolean(),
}).superRefine((v, ctx) => {
  if (v.dual + v.solo > v.total + 1e-6) ctx.addIssue({ code: "custom", path: ["total"], message: "Total must include dual and solo time" });
  if (v.xcDual + v.nightDual > 0 && v.dual === 0) ctx.addIssue({ code: "custom", path: ["dual"], message: "Enter the dual time these are part of" });
  if (v.soloXc > v.solo + 1e-6) ctx.addIssue({ code: "custom", path: ["soloXc"], message: "Can't be more than solo time" });
});

/** Hours a student logged before Flightline. Staff only. */
export async function savePriorTime(input: unknown): Promise<ActionResult> {
  return guard<object>(async () => {
    const parsed = PriorInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const session = await requireRole(...STAFF);
    const svc = createServiceClient();
    const { data: p } = await svc.from("people").select("id, role").eq("ghl_location_id", session.locationId).eq("id", v.studentId).maybeSingle();
    if (!p || (p as Row).role !== "student") return fail("NOT_FOUND", "That student isn't at this school.");
    const { error } = await svc.from("prior_flight_time").upsert({
      student_id: v.studentId, ghl_location_id: session.locationId, total: v.total, dual: v.dual, solo: v.solo, xc_dual: v.xcDual,
      night_dual: v.nightDual, instrument: v.instrument, solo_xc: v.soloXc, night_landings: v.nightLandings, towered_landings: v.toweredLandings,
      night_xc_100nm: v.nightXc100, long_solo_xc: v.longSoloXc, updated_by: session.userId, updated_at: new Date().toISOString(),
    }, { onConflict: "student_id" });
    if (error) {
      console.error("[training] save prior time failed", error.message);
      return fail("DB_ERROR", "Something went wrong. Please try again.");
    }
    revalidatePath("/training");
    return { ok: true };
  });
}

const ProfileInput = z.object({
  studentId: z.string().uuid(),
  goal: z.enum(["ppl_asel", "none"]),
  certificates: z.array(z.enum(CERT_KEYS)).max(10),
});

/** What a student is training for, and the certificates they already hold. Staff only. */
export async function saveTrainingProfile(input: unknown): Promise<ActionResult> {
  return guard<object>(async () => {
    const parsed = ProfileInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const session = await requireRole(...STAFF);
    const { data, error } = await createServiceClient().from("people")
      .update({ training_goal: v.goal, certificates_held: [...new Set(v.certificates)] })
      .eq("ghl_location_id", session.locationId).eq("id", v.studentId).eq("role", "student")
      .select("id").maybeSingle();
    if (error) {
      console.error("[training] save profile failed", error.message);
      return fail("DB_ERROR", "Something went wrong. Please try again.");
    }
    if (!data) return fail("NOT_FOUND", "That student isn't at this school.");
    revalidatePath("/training");
    return { ok: true };
  });
}
