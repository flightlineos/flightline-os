import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, LogIn, Plane, ShieldAlert } from "lucide-react";
import { isDevAuthEnabled } from "@/lib/env";
import { landingFor, safeNext } from "@/lib/auth/landing";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  invalid_credentials: "That username and password don't match an active account.",
  too_many_attempts: "Too many failed attempts. Wait 15 minutes and try again.",
  unavailable: "Sign-in is temporarily unavailable. Try again in a moment.",
  bad_origin: "Request blocked for security reasons. Reload the page and try again.",
};

const inputClass =
  "h-12 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink placeholder:text-ink-3 focus:border-emerald-400 focus:outline-none";

export default async function ConnectPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; role?: string; error?: string; u?: string; reset?: string }>;
}) {
  const { next, role, error, u, reset } = await searchParams;
  const session = await readSession();
  if (session) redirect(landingFor(session.appRole, next));

  const isStudent = role === "student";
  const nextPath = safeNext(next);
  const errorMessage = error ? (ERRORS[error] ?? "Something went wrong. Try again.") : null;
  const devLoginUrl = isDevAuthEnabled() ? (isStudent ? "/api/dev/login?role=student" : "/api/dev/login?role=dispatcher") : null;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-6 text-ink">
      <div className="w-full max-w-sm space-y-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-400">
          <Plane className="h-6 w-6" aria-hidden />
        </span>
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">Flightline OS</h1>
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-emerald-400">
            {isStudent ? "Student Pilot Portal" : "School & Dispatch Portal"}
          </p>
        </div>

        <form method="post" action="/api/auth/login" className="space-y-3 text-left">
          <p className="text-center text-sm text-ink-2">
            {isStudent
              ? "Sign in to view your upcoming flights, local weather, and pre-flight check-in."
              : "Sign in to manage fleet dispatch, aircraft squawks, and instructor schedules."}
          </p>
          {reset === "1" && !errorMessage && (
            <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-center text-sm text-emerald-300">Password updated. Sign in with your new password.</p>
          )}
          {errorMessage && (
            <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-950/60 p-3 text-sm text-red-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {errorMessage}
            </p>
          )}
          <input type="hidden" name="role" value={isStudent ? "student" : "school"} />
          {nextPath && <input type="hidden" name="next" value={nextPath} />}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink-2" htmlFor="username">Username</label>
            <input
              id="username"
              name="username"
              type="text"
              required
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              defaultValue={u ?? ""}
              autoFocus={!u}
              className={inputClass}
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink-2" htmlFor="password">Password</label>
            <input id="password" name="password" type="password" required autoComplete="current-password" autoFocus={Boolean(u)} className={inputClass} />
          </div>
          <button
            type="submit"
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 font-semibold text-canvas"
          >
            <LogIn className="h-5 w-5" aria-hidden /> Sign in
          </button>
          <p className="text-center text-xs text-ink-3"><Link href="/forgot" className="underline hover:text-ink">Forgot your password?</Link></p>
          <p className="text-center text-[11px] text-ink-3"><Link href="/terms" className="hover:text-ink">Terms</Link> · <Link href="/privacy" className="hover:text-ink">Privacy</Link></p>
          {devLoginUrl && (
            <a href={devLoginUrl} className="block text-center text-xs text-ink-3 underline hover:text-ink">
              Dev: continue as {isStudent ? "student" : "dispatcher"}
            </a>
          )}
        </form>

        {!isStudent && (
          <div className="space-y-2 border-t border-line pt-5">
            <p className="text-xs text-ink-3">New to Flightline?</p>
            <Link
              href="/trial/start"
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-4 font-semibold text-emerald-300 hover:bg-emerald-500/20"
            >
              Start 30-Day Free Trial <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        )}

        <div className="flex items-center justify-center gap-4 text-xs text-ink-3">
          <a href={isStudent ? "/connect?role=school" : "/connect?role=student"} className="underline hover:text-ink">
            {isStudent ? "Switch to School Sign In" : "Switch to Student Sign In"}
          </a>
          <span>•</span>
          <Link href="/" className="underline hover:text-ink">
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
