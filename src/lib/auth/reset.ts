import "server-only";
import crypto from "node:crypto";
import { sendPasswordResetEmail, appUrl } from "@/lib/email/account";
import { createServiceClient } from "@/lib/supabase/service";
import { revokeSessions } from "./live";
import { hashPassword } from "./password";
import { isDemoTenant } from "@/lib/demo/tenant";

const TTL_MS = 60 * 60 * 1000;
const MAX_PER_HOUR = 3;
const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/**
 * Emails a one-time reset link to the account matching a username or email. Always "succeeds"
 * from the caller's point of view so it can't be used to discover which accounts exist.
 * Only the token's hash is stored; links expire in an hour and work once.
 */
export async function requestPasswordReset(identifier: string): Promise<void> {
  const id = identifier.trim().toLowerCase();
  if (id.length < 3 || id.length > 200) return;
  const svc = createServiceClient();
  const col = id.includes("@") ? "email" : "username";
  const { data: prof } = await svc.from("profiles").select("id, full_name, email, username").eq(col, id).maybeSingle();
  if (!prof?.email) return;
  const { data: orgs } = await svc.from("organization_members").select("organizations(tenant_key)").eq("profile_id", prof.id);
  if ((orgs ?? []).some((m) => isDemoTenant((m.organizations as { tenant_key?: string } | null)?.tenant_key))) return;

  const since = new Date(Date.now() - TTL_MS).toISOString();
  const { count } = await svc.from("password_resets").select("id", { count: "exact", head: true }).eq("profile_id", prof.id).gte("created_at", since);
  if ((count ?? 0) >= MAX_PER_HOUR) return;

  const token = crypto.randomBytes(32).toString("base64url");
  const { error } = await svc.from("password_resets").insert({ profile_id: prof.id, token_hash: sha256(token), expires_at: new Date(Date.now() + TTL_MS).toISOString() });
  if (error) {
    console.error("[reset] could not store token", error.message);
    return;
  }
  await sendPasswordResetEmail({ to: String(prof.email), name: String(prof.full_name ?? ""), username: (prof.username as string | null) ?? null, url: appUrl(`/reset?token=${token}`) });
}

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A one-time "set your password" link for someone the school just added in bulk. Same table and
 * page as password resets, but valid for 7 days. After that, "Forgot password" still works.
 */
export async function createInviteLink(profileId: string): Promise<string | null> {
  const token = crypto.randomBytes(32).toString("base64url");
  const { error } = await createServiceClient().from("password_resets")
    .insert({ profile_id: profileId, token_hash: sha256(token), expires_at: new Date(Date.now() + INVITE_TTL_MS).toISOString() });
  if (error) {
    console.error("[invite] could not store token", error.message);
    return null;
  }
  return appUrl(`/reset?token=${token}&welcome=1`);
}

/** Same as createInviteLink, from an organization member id. */
export async function createInviteLinkForMember(memberId: string): Promise<string | null> {
  const { data } = await createServiceClient().from("organization_members").select("profile_id").eq("id", memberId).maybeSingle();
  return data?.profile_id ? createInviteLink(String(data.profile_id)) : null;
}

export type ResetResult = { ok: true; username: string | null } | { ok: false; error: "invalid_link" | "server" };

/** Checks a reset link without using it (to show the form or an "expired" message). */
export async function isResetTokenValid(token: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return false;
  const { data } = await createServiceClient().from("password_resets").select("id").eq("token_hash", sha256(token)).is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  return !!data;
}

export async function resetPassword(token: string, newPassword: string): Promise<ResetResult> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return { ok: false, error: "invalid_link" };
  const svc = createServiceClient();
  const now = new Date().toISOString();
  // Claim the token atomically: only one request can flip used_at from null.
  const { data: claimed } = await svc.from("password_resets").update({ used_at: now })
    .eq("token_hash", sha256(token)).is("used_at", null).gt("expires_at", now).select("profile_id").maybeSingle();
  if (!claimed) return { ok: false, error: "invalid_link" };
  const { data: prof, error } = await svc.from("profiles")
    .update({ password_hash: await hashPassword(newPassword), must_change_password: false })
    .eq("id", claimed.profile_id).select("username").maybeSingle();
  if (error || !prof) {
    console.error("[reset] password update failed", error?.message);
    return { ok: false, error: "server" };
  }
  await revokeSessions(String(claimed.profile_id)); // sign out every device (someone may have had the old password)
  // Any other outstanding links for this account stop working.
  await svc.from("password_resets").update({ used_at: now }).eq("profile_id", claimed.profile_id).is("used_at", null);
  return { ok: true, username: (prof.username as string | null) ?? null };
}
