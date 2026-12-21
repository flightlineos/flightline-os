"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, invalid, type ActionResult } from "@/lib/actions/common";
import { mapDbError } from "@/lib/flights/errors";
import { ensureSchoolLocation } from "@/lib/saas/location";
import { requireRole } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { loadSchoolPlan, planLimitMessage } from "@/lib/saas/plan";
import { BASE_MAX_AIRCRAFT } from "@/lib/saas/plans";

const DATE_OPT = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").nullable();

const AddAircraftInput = z.object({
  tailNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,10}$/, "Enter a tail number like N172FL"),
  makeModel: z.string().trim().max(80).nullable(),
  isForHire: z.boolean(),
  currentHobbs: z.number().min(0).max(999999),
  currentTach: z.number().min(0).max(999999),
  next100hrTach: z.number().min(0).max(999999).nullable(),
  annualDueDate: DATE_OPT,
});

export async function addAircraft(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guard<{ id: string }>(async () => {
    const parsed = AddAircraftInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const session = await requireRole("admin", "dispatcher");
    await ensureSchoolLocation(session.locationId);
    const { supabase, locationId } = await createTenantSupabaseClient();
    const d = parsed.data;

    const dupe = await supabase.from("aircraft").select("id, retired_at").eq("ghl_location_id", locationId).ilike("tail_number", d.tailNumber).maybeSingle();
    if (dupe.data && !dupe.data.retired_at) return fail("ALREADY_EXISTS", `${d.tailNumber} is already in your fleet.`);

    // FlightLine covers up to 4 airplanes; the 5th needs the school on Pro first (the form asks admins to confirm).
    const plan = await loadSchoolPlan(locationId);
    if (plan && plan.room < 1) {
      const isAdmin = session.appRole === "admin";
      return fail(isAdmin ? "PLAN_LIMIT" : "PLAN_LIMIT_ASK_ADMIN", planLimitMessage(isAdmin));
    }

    // Removed earlier: bring the same airplane back, with its history, instead of adding a second one.
    if (dupe.data?.retired_at) {
      const { error } = await supabase.from("aircraft").update({ retired_at: null }).eq("id", String(dupe.data.id)).eq("ghl_location_id", locationId);
      if (error) { const m = mapDbError(error); return fail(m.code, m.message); }
      revalidatePath("/maintenance"); revalidatePath("/dispatch"); revalidatePath("/");
      return { ok: true, id: String(dupe.data.id) };
    }

    const r1 = (n: number) => Math.round(n * 10) / 10;
    const { data, error } = await supabase
      .from("aircraft")
      .insert({
        ghl_location_id: locationId,
        tail_number: d.tailNumber,
        make_model: d.makeModel || null,
        is_for_hire: d.isForHire,
        current_hobbs: r1(d.currentHobbs),
        current_tach: r1(d.currentTach),
        next_100hr_tach: d.next100hrTach === null ? null : r1(d.next100hrTach),
        annual_due_date: d.annualDueDate,
      })
      .select("id")
      .single();
    if (error || !data) {
      const m = mapDbError(error);
      return fail(m.code, m.message);
    }
    revalidatePath("/maintenance"); revalidatePath("/dispatch"); revalidatePath("/");
    return { ok: true, id: String(data.id) };
  });
}

const ImportAircraftRows = z.array(z.object({
  line: z.number().int(),
  tailNumber: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,10}$/),
  makeModel: z.string().trim().max(80).nullable(),
  hobbs: z.number().min(0).max(999999),
  tach: z.number().min(0).max(999999),
  hourlyRateCents: z.number().int().min(0).max(10_000_000).nullable(),
})).max(100);

export type AircraftImportResult = { line: number; status: "created" | "skipped" | "error"; message: string };

/** Spreadsheet import (Fleet page). Tails already in the fleet are skipped, never overwritten. */
export async function importAircraft(input: unknown): Promise<AircraftImportResult[]> {
  const parsed = ImportAircraftRows.safeParse(input);
  if (!parsed.success) return [{ line: 0, status: "error", message: "Couldn't read those rows. Try again." }];
  const session = await requireRole("admin", "dispatcher");
  await ensureSchoolLocation(session.locationId);
  const { supabase, locationId } = await createTenantSupabaseClient();
  const { data: existing } = await supabase.from("aircraft").select("id, tail_number, retired_at").eq("ghl_location_id", locationId);
  const have = new Set((existing ?? []).filter((a) => !a.retired_at).map((a) => String(a.tail_number).toUpperCase()));
  const retired = new Map((existing ?? []).filter((a) => a.retired_at).map((a) => [String(a.tail_number).toUpperCase(), String(a.id)]));
  const plan = await loadSchoolPlan(locationId);
  let room = plan ? plan.room : Infinity;
  const results: AircraftImportResult[] = [];
  for (const a of parsed.data) {
    if (have.has(a.tailNumber)) { results.push({ line: a.line, status: "skipped", message: "Already in your fleet" }); continue; }
    if (room < 1) { results.push({ line: a.line, status: "error", message: "Over the 4 airplanes FlightLine covers. Move to FlightLine Pro on the Billing page, then import again." }); continue; }
    const back = retired.get(a.tailNumber);
    if (back) {
      const { error } = await supabase.from("aircraft").update({ retired_at: null }).eq("id", back).eq("ghl_location_id", locationId);
      if (error) { const m = mapDbError(error); results.push({ line: a.line, status: "error", message: m.message }); continue; }
      have.add(a.tailNumber); room -= 1;
      results.push({ line: a.line, status: "created", message: "Back in your fleet (it was removed before)" });
      continue;
    }
    const { error } = await supabase.from("aircraft").insert({
      ghl_location_id: locationId, tail_number: a.tailNumber, make_model: a.makeModel, is_for_hire: true,
      current_hobbs: a.hobbs, current_tach: a.tach, hourly_rate_cents: a.hourlyRateCents,
    });
    if (error) { const m = mapDbError(error); results.push({ line: a.line, status: "error", message: m.message }); continue; }
    have.add(a.tailNumber);
    room -= 1;
    results.push({ line: a.line, status: "created", message: a.hourlyRateCents === null ? "Added (no rate yet)" : "Added" });
  }
  if (results.some((r) => r.status === "created")) { revalidatePath("/maintenance"); revalidatePath("/dispatch"); revalidatePath("/billing"); }
  return results;
}

/**
 * Removes an airplane from the fleet. One that never flew or had a squawk is deleted outright (a typo, say);
 * one with history is retired: off the schedule, the Fleet page and the plan count, but its past flights,
 * bills and squawks keep pointing at it. Upcoming flights must be moved or cancelled first.
 */
export async function removeAircraft(input: unknown): Promise<ActionResult<{ tail: string; mode: "deleted" | "retired"; canSwitchDown: boolean }>> {
  return guard<{ tail: string; mode: "deleted" | "retired"; canSwitchDown: boolean }>(async () => {
    const parsed = z.object({ aircraftId: z.string().uuid() }).safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    await requireRole("admin", "dispatcher");
    const { supabase, locationId } = await createTenantSupabaseClient();
    const id = parsed.data.aircraftId;

    const { data: ac } = await supabase.from("aircraft").select("id, tail_number, retired_at").eq("id", id).eq("ghl_location_id", locationId).maybeSingle();
    if (!ac || ac.retired_at) return fail("NOT_FOUND", "That airplane isn't in your fleet.");
    const tail = String(ac.tail_number);

    const upcoming = await supabase.from("reservations").select("id", { count: "exact", head: true })
      .eq("ghl_location_id", locationId).eq("aircraft_id", id).eq("status", "booked").gt("end_time", new Date().toISOString());
    if (upcoming.error) { const m = mapDbError(upcoming.error); return fail(m.code, m.message); }
    const n = upcoming.count ?? 0;
    if (n > 0) return fail("HAS_FLIGHTS", `${tail} has ${n} upcoming flight${n === 1 ? "" : "s"}. Move ${n === 1 ? "it" : "them"} to another airplane or cancel ${n === 1 ? "it" : "them"} first, then remove ${tail}.`);

    const [res, sq] = await Promise.all([
      supabase.from("reservations").select("id", { count: "exact", head: true }).eq("ghl_location_id", locationId).eq("aircraft_id", id),
      supabase.from("squawks").select("id", { count: "exact", head: true }).eq("ghl_location_id", locationId).eq("aircraft_id", id),
    ]);
    if (res.error || sq.error) { const m = mapDbError(res.error ?? sq.error); return fail(m.code, m.message); }
    const hasHistory = (res.count ?? 0) > 0 || (sq.count ?? 0) > 0;

    const retire = () => supabase.from("aircraft").update({ retired_at: new Date().toISOString() }).eq("id", id).eq("ghl_location_id", locationId);
    let mode: "deleted" | "retired" = hasHistory ? "retired" : "deleted";
    let { error } = hasHistory ? await retire() : await supabase.from("aircraft").delete().eq("id", id).eq("ghl_location_id", locationId);
    // Something else still points at it (a record type not checked above): keep it, retired.
    if (error && !hasHistory && error.code === "23503") { mode = "retired"; ({ error } = await retire()); }
    if (error) { const m = mapDbError(error); return fail(m.code, m.message); }

    const plan = await loadSchoolPlan(locationId);
    revalidatePath("/maintenance"); revalidatePath("/dispatch"); revalidatePath("/billing"); revalidatePath("/");
    return { ok: true, tail, mode, canSwitchDown: !!plan && plan.plan === "pro" && plan.aircraftCount <= BASE_MAX_AIRCRAFT };
  });
}
