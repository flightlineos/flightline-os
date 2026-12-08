"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { sendFeedbackAlert } from "@/lib/email/account";
import { z } from "zod";
import { STAFF, fail, guard, invalid, type ActionResult } from "@/lib/actions/common";
import { getOrganizationByTenantKey } from "@/lib/saas/store";
import { requireRole } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";

const FeedbackInput = z.object({
  category: z.enum(["idea", "problem", "praise"]),
  message: z.string().trim().min(3, "Tell us a little more").max(4000, "Please keep it under 4,000 characters"),
  page: z.string().trim().max(200).optional(),
});

/** Staff-only (students never see the form). Stored server-side; the table has no client access. */
export async function submitFeedback(input: unknown): Promise<ActionResult> {
  return guard(async () => {
    const parsed = FeedbackInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const session = await requireRole(...STAFF);
    const org = await getOrganizationByTenantKey(session.locationId).catch(() => null);
    const ua = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
    const { error } = await createServiceClient().from("feedback").insert({
      tenant_key: session.locationId,
      school_name: org?.name ?? null,
      member_id: session.memberId ?? session.userId,
      user_name: session.name ?? null,
      user_role: session.appRole,
      category: parsed.data.category,
      message: parsed.data.message,
      page: parsed.data.page ?? null,
      user_agent: ua,
    });
    if (error) {
      console.error("[feedback] insert failed", error.message);
      return fail("UNAVAILABLE", "We couldn't send that right now. Please email support@flightlineos.com instead.");
    }
    const alert = { category: parsed.data.category, message: parsed.data.message, schoolName: org?.name ?? null, userName: session.name ?? null, role: session.appRole, page: parsed.data.page ?? null };
    try { after(() => sendFeedbackAlert(alert)); } catch (e) { console.error("[email] could not schedule feedback alert", e); }
    return { ok: true };
  });
}
