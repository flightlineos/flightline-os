"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, invalid, STAFF, type ActionResult } from "@/lib/actions/common";
import { requireRole } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";
import { defaultExpiry, isDate, KIND_KEYS } from "./endorsements";
import { schoolTimezone } from "./load";
import { addDays, todayInTz } from "@/lib/dispatch/time";

const date = z.string().refine(isDate, "Enter a date");

const AddInput = z.object({
  studentId: z.string().uuid(),
  kind: z.enum(KIND_KEYS),
  label: z.string().trim().max(120).optional(),
  aircraft: z.string().trim().max(60).optional(),
  issuedOn: date,
  /** "" = no expiration; omitted = the default for the kind. */
  expiresOn: z.union([date, z.literal("")]).optional(),
  cfiId: z.string().uuid().optional(),
  notes: z.string().trim().max(1000).optional(),
}).superRefine((v, ctx) => {
  if (v.kind === "other" && !v.label) ctx.addIssue({ code: "custom", path: ["label"], message: "Name the endorsement" });
  if (v.expiresOn && v.expiresOn < v.issuedOn) ctx.addIssue({ code: "custom", path: ["expiresOn"], message: "Must be on or after the issue date" });
});

type Row = Record<string, unknown>;

export async function addEndorsement(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guard<{ id: string }>(async () => {
    const parsed = AddInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const session = await requireRole(...STAFF);
    const loc = session.locationId;
    const svc = createServiceClient();

    const tz = await schoolTimezone(loc);
    const today = todayInTz(tz);
    if (v.issuedOn > addDays(today, 1)) return { ok: false, code: "INVALID_INPUT", message: "The issue date can't be in the future.", fieldErrors: { issuedOn: ["Can't be in the future"] } };

    const ids = [v.studentId, ...(v.cfiId ? [v.cfiId] : [])];
    const { data: people, error: pe } = await svc.from("people").select("id, role, full_name, ghl_user_id").eq("ghl_location_id", loc).in("id", ids);
    if (pe) return fail("DB_ERROR", "Something went wrong. Please try again.");
    const rows = (people ?? []) as Row[];
    const student = rows.find((p) => p.id === v.studentId);
    if (!student || student.role !== "student") return fail("NOT_FOUND", "That student isn't at this school.");

    let cfi = v.cfiId ? rows.find((p) => p.id === v.cfiId && p.role === "cfi") : undefined;
    if (v.cfiId && !cfi) return fail("NOT_FOUND", "That instructor isn't at this school.");
    if (!cfi && session.appRole === "cfi") {
      const me = await svc.from("people").select("id, full_name").eq("ghl_location_id", loc).eq("ghl_user_id", session.userId).maybeSingle();
      cfi = (me.data as Row | null) ?? undefined;
    }

    const expiresOn = v.expiresOn === undefined ? defaultExpiry(v.kind, v.issuedOn) : v.expiresOn || null;
    const { data, error } = await svc.from("endorsements").insert({
      ghl_location_id: loc,
      student_id: v.studentId,
      kind: v.kind,
      label: v.kind === "other" ? v.label : null,
      aircraft: v.aircraft || null,
      issued_on: v.issuedOn,
      expires_on: expiresOn,
      cfi_id: cfi ? String(cfi.id) : null,
      cfi_name: cfi ? String(cfi.full_name) : null,
      notes: v.notes || null,
      created_by: session.userId,
    }).select("id").single();
    if (error || !data) {
      console.error("[training] add endorsement failed", error?.message);
      return fail("DB_ERROR", "Something went wrong. Please try again.");
    }
    revalidatePath("/training");
    return { ok: true, id: String((data as Row).id) };
  });
}

export async function revokeEndorsement(input: unknown): Promise<ActionResult> {
  return guard<object>(async () => {
    const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const session = await requireRole(...STAFF);
    const { data, error } = await createServiceClient()
      .from("endorsements")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", parsed.data.id)
      .eq("ghl_location_id", session.locationId)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle();
    if (error) return fail("DB_ERROR", "Something went wrong. Please try again.");
    if (!data) return fail("NOT_FOUND", "That endorsement was already removed.");
    revalidatePath("/training");
    return { ok: true };
  });
}
