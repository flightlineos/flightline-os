"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, invalid, type ActionResult } from "@/lib/actions/common";
import { mapDbError } from "@/lib/flights/errors";
import { ensureSchoolLocation } from "@/lib/saas/location";
import { requireRole } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";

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

    const dupe = await supabase.from("aircraft").select("id").eq("ghl_location_id", locationId).ilike("tail_number", d.tailNumber).maybeSingle();
    if (dupe.data) return fail("ALREADY_EXISTS", `${d.tailNumber} is already in your fleet.`);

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
