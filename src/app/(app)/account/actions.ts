"use server";

import { redirect } from "next/navigation";
import { reissueSessionCookie, requirePageSession } from "@/lib/session";
import { landingFor, safeNext } from "@/lib/auth/landing";
import { PasswordSchema, hashPassword, verifyPassword } from "@/lib/auth/password";
import { findMemberCredentials, getMemberById, setMemberPassword } from "@/lib/saas/store";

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
