import Link from "next/link";
import { ArrowRight, CheckCircle2, Mail, Plane, ShieldAlert } from "lucide-react";
import { isDevAuthEnabled } from "@/lib/env";
import { redirect } from "next/navigation";
import { landingFor, safeNext } from "@/lib/auth/landing";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  invalid_email: "Enter a valid email address.",
  link_expired: "That sign-in link is invalid or has expired. Request a new one below.",
  not_provisioned: "This email isn't linked to an active FlightLine account. Ask your school admin to add you.",
  email_unavailable: "Email sign-in isn't configured on this server yet. Contact support.",
  bad_origin: "Request blocked for security reasons. Reload the page and try again.",
};

export default async function ConnectPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; role?: string; sent?: string; error?: string }>;
}) {
  const { next, role, sent, error } = await searchParams;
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
          <h1 className="text-xl font-semibold">FlightLine OS</h1>
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-emerald-400">
            {isStudent ? "Student Pilot Portal" : "School & Dispatch Portal"}
          </p>
        </div>

        {sent === "1" ? (
          <div className="space-y-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 text-left text-sm text-ink-2">
            <p className="flex items-center gap-2 font-semibold text-ink">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" aria-hidden /> Check your email
            </p>
            <p>If that address belongs to an active account, we&apos;ve sent a sign-in link. It expires in 15 minutes.</p>
            <a href={isStudent ? "/connect?role=student" : "/connect"} className="text-xs underline hover:text-ink">
              Use a different email
            </a>
          </div>
        ) : (
          <form method="post" action="/api/auth/login" className="space-y-3 text-left">
            <p className="text-center text-sm text-ink-2">
              {isStudent
                ? "Sign in to view your upcoming flights, weather minimums, and pre-flight check-in."
                : "Sign in to manage fleet dispatch, aircraft squawks, and instructor schedules."}
            </p>
            {errorMessage && (
              <p className="flex items-start gap-2 rounded-lg bg-red-950/60 p-3 text-sm text-red-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {errorMessage}
              </p>
            )}
            <input type="hidden" name="role" value={isStudent ? "student" : "school"} />
            {nextPath && <input type="hidden" name="next" value={nextPath} />}
            <label className="block text-xs font-semibold text-ink-2" htmlFor="email">
              Email address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@flightschool.com"
              className="h-12 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink placeholder:text-ink-3 focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="submit"
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 font-semibold text-canvas"
            >
              <Mail className="h-5 w-5" aria-hidden /> Email me a sign-in link
            </button>
            {devLoginUrl && (
              <a href={devLoginUrl} className="block text-center text-xs text-ink-3 underline hover:text-ink">
                Dev: continue as {isStudent ? "student" : "dispatcher"}
              </a>
            )}
          </form>
        )}

        {!isStudent && (
          <div className="space-y-2 border-t border-line pt-5">
            <p className="text-xs text-ink-3">New to FlightLine OS?</p>
            <Link
              href="/trial"
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-4 font-semibold text-emerald-300 hover:bg-emerald-500/20"
            >
              Start 14-Day Free Trial <ArrowRight className="h-4 w-4" aria-hidden />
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
