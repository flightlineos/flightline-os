import { ShieldAlert } from "lucide-react";
import PasswordInput from "@/components/ui/PasswordInput";
import { changePassword } from "@/app/(app)/account/actions";

const ERRORS: Record<string, string> = {
  current: "Your current password is incorrect.",
  mismatch: "The new passwords don't match.",
  same: "Choose a password different from your current one.",
  weak: "Passwords need at least 8 characters.",
  unavailable: "Couldn't save your password. Try again in a moment.",
};

const inputClass = "h-12 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink focus:border-emerald-400 focus:outline-none";

/** Change-password form (server-rendered; works without JavaScript). */
export default function PasswordForm({ first = false, next, error, done }: { first?: boolean; next?: string | null; error?: string; done?: boolean }) {
  return (
    <form action={changePassword} className="space-y-3">
      {first && <input type="hidden" name="first" value="1" />}
      {next && <input type="hidden" name="next" value={next} />}
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-950/60 p-3 text-sm text-red-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {ERRORS[error] ?? ERRORS.unavailable}
        </p>
      )}
      {done && <p role="status" className="rounded-lg bg-emerald-500/15 p-3 text-sm text-emerald-200">Password updated. Your other devices were signed out.</p>}
      <label className="block space-y-1.5">
        <span className="text-xs font-semibold text-ink-2">{first ? "Temporary password" : "Current password"}</span>
        <PasswordInput name="current" required autoComplete="current-password" className={inputClass} />
      </label>
      <label className="block space-y-1.5">
        <span className="text-xs font-semibold text-ink-2">New password (8+ characters)</span>
        <PasswordInput name="password" required minLength={8} autoComplete="new-password" className={inputClass} />
      </label>
      <label className="block space-y-1.5">
        <span className="text-xs font-semibold text-ink-2">Confirm new password</span>
        <PasswordInput name="confirm" required minLength={8} autoComplete="new-password" className={inputClass} />
      </label>
      <button type="submit" className="min-h-[48px] w-full rounded-lg bg-emerald-500 px-4 font-semibold text-canvas hover:bg-emerald-400">
        {first ? "Save password" : "Change password"}
      </button>
    </form>
  );
}
