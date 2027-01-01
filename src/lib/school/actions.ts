"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { fail, guard, invalid, type ActionResult } from "@/lib/actions/common";
import { DEMO_OFF, isDemoTenant } from "@/lib/demo/tenant";
import { sendAutopayBackOnEmails } from "@/lib/email/payments";
import { requireRole } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";

const AutopayInput = z.object({ allow: z.boolean() });

/** Admin: let students turn on auto-pay (their saved card is charged after each flight). Off by default. */
export async function setAllowAutopay(input: unknown): Promise<ActionResult> {
  return guard(async () => {
    const p = AutopayInput.safeParse(input);
    if (!p.success) return invalid(p.error);
    const s = await requireRole("admin");
    if (isDemoTenant(s.locationId)) return fail("DEMO", DEMO_OFF);
    // Only a real change from off to on counts, so a double click doesn't email twice.
    const { data: changed, error } = await createServiceClient().from("organizations").update({ allow_autopay: p.data.allow })
      .eq("tenant_key", s.locationId).eq("allow_autopay", !p.data.allow).select("id");
    if (error) return fail("DB_ERROR", "Couldn't save that. Please try again.");
    // Saved cards start being charged again: tell those students.
    if (p.data.allow && changed?.length) try { after(() => sendAutopayBackOnEmails(s.locationId)); } catch (e) { console.error("[email] could not schedule auto-pay notice", e); }
    revalidatePath("/billing");
    revalidatePath("/");
    return { ok: true };
  });
}

const ReplyToInput = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254) });

/** Admin: where students' replies to Flightline emails go (the school's contact email). */
export async function updateReplyToEmail(input: unknown): Promise<ActionResult> {
  return guard(async () => {
    const p = ReplyToInput.safeParse(input);
    if (!p.success) return invalid(p.error);
    const s = await requireRole("admin");
    if (isDemoTenant(s.locationId)) return fail("DEMO", DEMO_OFF);
    const { error } = await createServiceClient().from("organizations").update({ contact_email: p.data.email }).eq("tenant_key", s.locationId);
    if (error) return fail("DB_ERROR", "Couldn't save that. Please try again.");
    revalidatePath("/billing");
    return { ok: true };
  });
}
