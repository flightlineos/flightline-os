import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { KeyRound, MailCheck } from "lucide-react";
import { isLockedOut, recordFailure } from "@/lib/auth/rate-limit";
import { requestPasswordReset } from "@/lib/auth/reset";
import { PendingSubmit } from "@/components/ui/PendingSubmit";

export const dynamic = "force-dynamic";

const inputClass = "min-h-[48px] w-full rounded-lg border border-line bg-panel px-3 text-base text-ink placeholder:text-ink-3 focus:border-emerald-500 focus:outline-none";

async function requestAction(formData: FormData) {
  "use server";
  const identifier = String(formData.get("identifier") ?? "").slice(0, 200);
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const key = `reset:${ip}`;
  if (!(await isLockedOut(key))) {
    await recordFailure(key); // counts every request: at most a handful per IP per 15 minutes
    await requestPasswordReset(identifier).catch((e) => console.error("[reset] request failed", e));
  }
  redirect("/forgot?sent=1");
}

export default async function ForgotPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-6 text-ink">
      <div className="w-full max-w-sm space-y-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-400">
          {sent ? <MailCheck className="h-6 w-6" aria-hidden /> : <KeyRound className="h-6 w-6" aria-hidden />}
        </span>
        {sent ? (
          <div className="space-y-2">
            <h1 className="text-xl font-semibold">Check your email</h1>
            <p className="text-sm text-ink-2">If that account has an email address, we&apos;ve sent a link to reset the password. It expires in 1 hour.</p>
            <p className="text-xs text-ink-3">No email? Check spam, or ask your school admin to reset it for you.</p>
          </div>
        ) : (
          <form action={requestAction} className="space-y-3 text-left">
            <h1 className="text-center text-xl font-semibold">Forgot your password?</h1>
            <p className="text-center text-sm text-ink-2">Enter your username or email and we&apos;ll email you a reset link.</p>
            <label className="block text-xs font-semibold text-ink-2" htmlFor="identifier">Username or email</label>
            <input id="identifier" name="identifier" required autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" className={inputClass} />
            <PendingSubmit className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-emerald-500 px-4 font-semibold text-canvas">Email me a reset link</PendingSubmit>
          </form>
        )}
        <Link href="/connect" className="block text-xs text-ink-3 underline hover:text-ink">Back to sign in</Link>
      </div>
    </main>
  );
}
