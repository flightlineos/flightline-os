"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, invalid, type ActionResult } from "@/lib/actions/common";
import { mapDbError } from "@/lib/flights/errors";
import { requireRole } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";

const DATE_OPT = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").nullable();

const UpdateMaintenanceInput = z.object({
  aircraftId: z.string().uuid("Invalid aircraft ID"),
  makeModel: z.string().trim().max(80).nullable().optional(),
  status: z.enum(["available", "maintenance", "grounded"]),
  groundedReason: z.string().trim().max(400).nullable(),
  isForHire: z.boolean(),
  currentHobbs: z.number().min(0).max(999999),
  currentTach: z.number().min(0).max(999999),
  next100hrTach: z.number().min(0).max(999999).nullable(),
  annualDueDate: DATE_OPT,
  eltDueDate: DATE_OPT,
  transponderDueDate: DATE_OPT,
});

export async function updateAircraftMaintenance(input: unknown): Promise<ActionResult<{ status: string; groundedReason: string | null }>> {
  return guard<{ status: string; groundedReason: string | null }>(async () => {
    const parsed = UpdateMaintenanceInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    await requireRole("admin", "dispatcher");
    const { supabase, locationId } = await createTenantSupabaseClient();
    const d = parsed.data;
    const reason = d.status === "available" ? null : d.groundedReason && d.groundedReason.length > 0 ? d.groundedReason : d.status === "maintenance" ? "Scheduled maintenance" : "Grounded by maintenance";
    const { data, error } = await supabase
      .from("aircraft")
      .update({
        ...(d.makeModel !== undefined ? { make_model: d.makeModel || null } : {}),
        status: d.status, grounded_reason: reason, is_for_hire: d.isForHire,
        current_hobbs: Math.round(d.currentHobbs * 10) / 10, current_tach: Math.round(d.currentTach * 10) / 10,
        next_100hr_tach: d.next100hrTach === null ? null : Math.round(d.next100hrTach * 10) / 10,
        annual_due_date: d.annualDueDate, elt_due_date: d.eltDueDate, transponder_due_date: d.transponderDueDate,
      })
      .eq("id", d.aircraftId).eq("ghl_location_id", locationId).select("status, grounded_reason").single();
    if (error || !data) {
      const m = mapDbError(error);
      return fail(m.code, m.message);
    }
    revalidatePath("/maintenance"); revalidatePath("/dispatch"); revalidatePath("/");
    return { ok: true, status: String(data.status), groundedReason: (data.grounded_reason as string | null) ?? null };
  });
}
