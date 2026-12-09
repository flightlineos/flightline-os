import { redirect } from "next/navigation";
import { KeyRound, ShieldAlert } from "lucide-react";
import { reissueSessionCookie, requirePageSession } from "@/lib/session";
import { landingFor, safeNext } from "@/lib/auth/landing";
import { PasswordSchema, hashPassword, verifyPassword } from "@/lib/auth/password";
import { findMemberCredentials, getMemberById, setMemberPassword } from "@/lib/saas/store";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  current: "Your current password is incorrect.",
  mismatch: "The new passwords don't match.",
  same: "Choose a password different from your current one.",
  weak: "Passwords need at least 8 characters.",
  unavailable: "Couldn't save your password. Try again in a moment.",
};

const inputClass =
  "h-12 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink focus:border-emerald-400 focus:outline-none";

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ first?: string; next?: string; error?: string; done?: string }>;
}) {
  const session = await requirePageSession("/account/password");
  const { first, next, error, done } = await searchParams;
  const isFirst = first === "1";
  const nextPath = safeNext(next);

  async function changePassword(formData: FormData) {
    "use server";
    const s = await requirePageSession("/account/password");
    const keep = new URLSearchParams();
    if (isFirst) keep.set("first", "1");
    if (nextPath) keep.set("next", nextPath);
    const fail = (code: string): never => {
      keep.set("error", code);
      redirect(`/account/password?${keep.toString()}`);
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
    redirect(isFirst ? landingFor(s.appRole, nextPath) : "/account/password?done=1");
  }

  return (
    <main className="mx-auto max-w-sm space-y-5 p-6">
      <div className="space-y-1">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-ink">
          <KeyRound className="h-5 w-5 text-emerald-400" aria-hidden /> {isFirst ? "Set your password" : "Change password"}
        </h1>
        <p className="text-sm text-ink-2">
          {isFirst
            ? "You signed in with a temporary password from your school. Choose your own to continue."
            : `Signed in as ${session.name ?? session.email ?? "your account"}.`}
        </p>
      </div>

      {!session.memberId ? (
        <p className="rounded-lg border border-line p-3 text-sm text-ink-3">Password changes aren&apos;t available for dev sessions.</p>
      ) : (
        <form action={changePassword} className="space-y-3">
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-950/60 p-3 text-sm text-red-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {ERRORS[error] ?? ERRORS.unavailable}
            </p>
          )}
          {done === "1" && <p className="rounded-lg bg-emerald-500/15 p-3 text-sm text-emerald-200">Password updated.</p>}
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-ink-2">{isFirst ? "Temporary password" : "Current password"}</span>
            <input name="current" type="password" required autoComplete="current-password" className={inputClass} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-ink-2">New password (8+ characters)</span>
            <input name="password" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-ink-2">Confirm new password</span>
            <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
          </label>
          <button type="submit" className="min-h-[48px] w-full rounded-lg bg-emerald-500 px-4 font-semibold text-canvas">
            Save password
          </button>
        </form>
      )}
    </main>
  );
}

