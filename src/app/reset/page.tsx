import Link from "next/link";
import PasswordInput from "@/components/ui/PasswordInput";
import { redirect } from "next/navigation";
import { KeyRound, ShieldAlert } from "lucide-react";
import { PasswordSchema } from "@/lib/auth/password";
import { isResetTokenValid, resetPassword } from "@/lib/auth/reset";
import { PendingSubmit } from "@/components/ui/PendingSubmit";

export const dynamic = "force-dynamic";

const inputClass = "min-h-[48px] w-full rounded-lg border border-line bg-panel px-3 text-base text-ink focus:border-emerald-500 focus:outline-none";

async function resetAction(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const welcome = formData.get("welcome") === "1" ? "&welcome=1" : "";
  const back = (e: string) => redirect(`/reset?token=${encodeURIComponent(token)}&error=${e}${welcome}`);
  const pw = PasswordSchema.safeParse(password);
  if (!pw.success) back("weak");
  if (password !== confirm) back("mismatch");
  const r = await resetPassword(token, password);
  if (!r.ok) back(r.error);
  redirect(`/connect?reset=1${r.ok && r.username ? `&u=${encodeURIComponent(r.username)}` : ""}`);
}

const ERRORS: Record<string, string> = {
  weak: "Use at least 8 characters.",
  mismatch: "The two passwords don't match.",
  server: "Something went wrong. Please try again.",
};

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string; welcome?: string }> }) {
  const { token = "", error, welcome } = await searchParams;
  const isWelcome = welcome === "1";
  const valid = error === "invalid_link" ? false : await isResetTokenValid(token);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-6 text-ink">
      <div className="w-full max-w-sm space-y-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-400"><KeyRound className="h-6 w-6" aria-hidden /></span>
        {!valid ? (
          <div className="space-y-2">
            <h1 className="text-xl font-semibold">This link has expired</h1>
            <p className="text-sm text-ink-2">{isWelcome ? "Links in welcome emails work once and last 7 days. Send yourself a new one to finish setting up." : "Reset links work once and last 1 hour."}</p>
            <Link href="/forgot" className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-emerald-500 px-5 font-semibold text-canvas">Send a new link</Link>
          </div>
        ) : (
          <form action={resetAction} className="space-y-3 text-left">
            <h1 className="text-center text-xl font-semibold">{isWelcome ? "Welcome! Choose your password" : "Choose a new password"}</h1>
            {isWelcome && <input type="hidden" name="welcome" value="1" />}
            {error && ERRORS[error] && <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-950/60 p-3 text-sm text-red-200"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {ERRORS[error]}</p>}
            <input type="hidden" name="token" value={token} />
            <label className="block text-xs font-semibold text-ink-2" htmlFor="password">New password</label>
            <PasswordInput id="password" name="password" required minLength={8} autoFocus autoComplete="new-password" className={inputClass} />
            <label className="block text-xs font-semibold text-ink-2" htmlFor="confirm">Type it again</label>
            <PasswordInput id="confirm" name="confirm" required minLength={8} autoComplete="new-password" className={inputClass} />
            <PendingSubmit className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-emerald-500 px-4 font-semibold text-canvas">Save password</PendingSubmit>
          </form>
        )}
        <Link href="/connect" className="block text-xs text-ink-3 underline hover:text-ink">Back to sign in</Link>
      </div>
    </main>
  );
}
