"use server";

import { redirect } from "next/navigation";
import { reissueSessionCookie, requirePageSession } from "@/lib/session";
import { landingFor, safeNext } from "@/lib/auth/landing";
import { PasswordSchema, hashPassword, verifyPassword } from "@/lib/auth/password";
import { findMemberCredentials, getMemberById, setMemberPassword, updateMemberDetails } from "@/lib/saas/store";
import { OwnDetailsSchema } from "@/lib/people/contact";

/**
 * Change password. Used by the Profile page and by the first sign-in page (temporary password),
 * which sends first=1 and the page to continue to.
 */
export async function changePassword(formData: FormData) {
  const isFirst = formData.get("first") === "1";
  const nextPath = safeNext(formData.get("next"));
  const s = await requirePageSession(isFirst ? "/account/password" : "/account");
  const keep = new URLSearchParams();
  if (isFirst) keep.set("first", "1");
  if (nextPath) keep.set("next", nextPath);
  const fail = (code: string): never => {
    keep.set("error", code);
    redirect(`${isFirst ? "/account/password" : "/account"}?${keep.toString()}#password`);
  };

  if (!s.memberId) return fail("unavailable");
  const current = String(formData.get("current") ?? "");
  const pw = String(formData.get("password") ?? "");
  if (pw !== String(formData.get("confirm") ?? "")) return fail("mismatch");
  if (!PasswordSchema.safeParse(pw).success) return fail("weak");
  if (pw === current) return fail("same");

  let code: string | null = null;
  try {
    const member = await getMemberById(s.memberId);
    const creds = member?.username ? await findMemberCredentials(member.username) : null;
    if (!member || !creds || creds.member.id !== member.id) code = "unavailable";
    else if (!(await verifyPassword(current, creds.passwordHash))) code = "current";
    else await setMemberPassword(member.organizationId, member.id, await hashPassword(pw), false);
  } catch (e) {
    console.error("[account/password]", e);
    code = "unavailable";
  }
  if (code) return fail(code);
  await reissueSessionCookie(s); // other devices are signed out; this one stays in
  redirect(isFirst ? landingFor(s.appRole, nextPath) : "/account?done=1#password");
}

/** Profile: change your own name and phone. Email stays with the school (resets and receipts go there). */
export async function updateMyDetails(formData: FormData) {
  const s = await requirePageSession("/account");
  const p = OwnDetailsSchema.safeParse({ fullName: String(formData.get("fullName") ?? ""), phone: String(formData.get("phone") ?? "") });
  if (!p.success) redirect(`/account?detailsError=${encodeURIComponent(p.error.issues[0]?.message ?? "Check your details.")}`);
  if (!s.memberId) redirect("/account?detailsError=" + encodeURIComponent("Not available for dev sessions."));
  let ok = true;
  try {
    const member = await getMemberById(s.memberId);
    if (!member) ok = false;
    else await updateMemberDetails(member.organizationId, member.id, { fullName: p.data.fullName, phoneE164: p.data.phone });
  } catch (e) {
    console.error("[account/details]", e);
    ok = false;
  }
  redirect(ok ? "/account?saved=1" : "/account?detailsError=" + encodeURIComponent("Couldn't save. Try again in a moment."));
}
