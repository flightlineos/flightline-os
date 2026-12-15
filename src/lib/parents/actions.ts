"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, invalid, STAFF, type ActionResult } from "@/lib/actions/common";
import { requireRole } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";
import { env } from "@/lib/env";
import { isDemoTenant, DEMO_OFF } from "@/lib/demo/tenant";
import { createBalanceCheckout, MAX_PAYMENT_CENTS, MIN_PAYMENT_CENTS } from "@/lib/payments/connect";
import { sendParentLinkEmail } from "@/lib/email/parents";
import { parentLinkFor } from "./load";
import { readParentToken } from "./token";

type Row = Record<string, unknown>;
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

const GuardianInput = z.object({
  studentId: z.string().uuid(),
  isMinor: z.boolean(),
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().max(254).optional(),
  phone: z.string().trim().max(30).optional(),
}).superRefine((v, ctx) => {
  if (v.email && !EMAIL.test(v.email)) ctx.addIssue({ code: "custom", path: ["email"], message: "Enter a valid email" });
  if (v.isMinor && !v.email) ctx.addIssue({ code: "custom", path: ["email"], message: "A student under 18 needs a parent or guardian email" });
  if (v.email && !v.name) ctx.addIssue({ code: "custom", path: ["name"], message: "Add the parent or guardian's name" });
});

async function studentRow(loc: string, id: string): Promise<Row | null> {
  const { data } = await createServiceClient().from("people").select("id, full_name, role, guardian_name, guardian_email, guardian_link_version").eq("ghl_location_id", loc).eq("id", id).maybeSingle();
  const r = data as Row | null;
  return r && r.role === "student" ? r : null;
}

/** Staff: set a student's parent/guardian. Changing the email invalidates links sent to the old one. */
export async function saveGuardian(input: unknown): Promise<ActionResult> {
  return guard<object>(async () => {
    const parsed = GuardianInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const session = await requireRole(...STAFF);
    const cur = await studentRow(session.locationId, v.studentId);
    if (!cur) return fail("NOT_FOUND", "That student isn't at this school.");
    const email = v.email ? v.email.toLowerCase() : null;
    const emailChanged = (cur.guardian_email ?? null) !== email;
    const { error } = await createServiceClient().from("people").update({
      is_minor: v.isMinor, guardian_name: v.name || null, guardian_email: email, guardian_phone: v.phone || null,
      ...(emailChanged ? { guardian_link_version: Number(cur.guardian_link_version ?? 1) + 1, guardian_link_sent_at: null } : {}),
    }).eq("ghl_location_id", session.locationId).eq("id", v.studentId);
    if (error) { console.error("[parents] save failed", error.message); return fail("DB_ERROR", "Something went wrong. Please try again."); }
    revalidatePath("/training");
    return { ok: true };
  });
}

/** Staff: email the parent their private link. Demo schools get the link back instead of an email. */
export async function sendParentLink(input: unknown): Promise<ActionResult<{ url: string; emailed: boolean }>> {
  return guard<{ url: string; emailed: boolean }>(async () => {
    const parsed = z.object({ studentId: z.string().uuid() }).safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const session = await requireRole(...STAFF);
    const cur = await studentRow(session.locationId, parsed.data.studentId);
    if (!cur) return fail("NOT_FOUND", "That student isn't at this school.");
    if (!cur.guardian_email) return fail("NO_GUARDIAN", "Add a parent or guardian email first.");
    const url = parentLinkFor(String(cur.id), Number(cur.guardian_link_version ?? 1));
    if (isDemoTenant(session.locationId)) return { ok: true, url, emailed: false };
    const sent = await sendParentLinkEmail(session.locationId, { to: String(cur.guardian_email), guardianName: (cur.guardian_name as string | null) ?? null, studentName: String(cur.full_name), url });
    if (!sent) return fail("EMAIL", "The email couldn't be sent. Check the address and try again.");
    await createServiceClient().from("people").update({ guardian_link_sent_at: new Date().toISOString() }).eq("id", String(cur.id)).eq("ghl_location_id", session.locationId);
    revalidatePath("/training");
    return { ok: true, url, emailed: true };
  });
}

/** Staff: turn off every link sent so far (e.g. a forwarded email). Send a new one afterwards. */
export async function resetParentLink(input: unknown): Promise<ActionResult> {
  return guard<object>(async () => {
    const parsed = z.object({ studentId: z.string().uuid() }).safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const session = await requireRole(...STAFF);
    const cur = await studentRow(session.locationId, parsed.data.studentId);
    if (!cur) return fail("NOT_FOUND", "That student isn't at this school.");
    const { error } = await createServiceClient().from("people").update({ guardian_link_version: Number(cur.guardian_link_version ?? 1) + 1, guardian_link_sent_at: null })
      .eq("ghl_location_id", session.locationId).eq("id", String(cur.id));
    if (error) return fail("DB_ERROR", "Something went wrong. Please try again.");
    revalidatePath("/training");
    return { ok: true };
  });
}

/** Parent (no sign-in; the signed link is the credential): pay toward the student's balance. */
export async function parentPay(input: unknown): Promise<ActionResult<{ url: string }>> {
  return guard<{ url: string }>(async () => {
    const parsed = z.object({
      token: z.string().max(200),
      amountCents: z.number().int().min(MIN_PAYMENT_CENTS, "The minimum is $5").max(MAX_PAYMENT_CENTS, "That's more than one online payment allows"),
    }).safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const t = readParentToken(parsed.data.token, env().SESSION_SECRET);
    if (!t) return fail("INVALID_LINK", "This link isn't valid anymore. Ask the school for a new one.");
    const { data } = await createServiceClient().from("people").select("id, ghl_location_id, role, active, guardian_email, guardian_link_version").eq("id", t.personId).maybeSingle();
    const p = data as Row | null;
    if (!p || p.role !== "student" || !p.active || !p.guardian_email || Number(p.guardian_link_version) !== t.version) return fail("INVALID_LINK", "This link isn't valid anymore. Ask the school for a new one.");
    const loc = String(p.ghl_location_id);
    if (isDemoTenant(loc)) return fail("DEMO", DEMO_OFF);
    const r = await createBalanceCheckout({ tenantKey: loc, studentId: String(p.id), studentEmail: String(p.guardian_email), amountCents: parsed.data.amountCents, returnPath: `/parent/${parsed.data.token}` });
    return r.ok ? { ok: true, url: r.url } : fail("STRIPE", r.message);
  });
}
