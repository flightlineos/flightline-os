import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, CheckCircle2, ClipboardCheck, CloudSun, Plane, Wrench } from "lucide-react";
import TrialSignupForm from "@/components/trial/TrialSignupForm";
import { PRICE_MONTHLY } from "@/lib/saas/founding-offer";
import VisitTracker from "@/components/VisitTracker";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Start your free 30-day trial · FlightLine",
  description: "Set up your flight school on FlightLine free for 30 days, then $249/mo flat. Month to month, cancel online anytime.",
  alternates: { canonical: "/trial" },
};

export default async function TrialPage({
  searchParams,
}: {
  searchParams: Promise<{ activated?: string; canceled?: string; school?: string; icao?: string }>;
}) {
  const params = await searchParams;
  const activated = params.activated === "1";

  return (
    <main className="min-h-screen bg-canvas text-ink">
      <VisitTracker path="/trial" />
      <header className="border-b border-line bg-panel/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2 font-bold tracking-tight">
            <Plane className="h-5 w-5 text-emerald-400" aria-hidden />
            <span>Flightline OS</span>
          </div>
          <Link href="/connect" className="text-xs font-semibold text-ink-2 hover:text-ink">
            Existing school sign in
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-10 md:py-14">
        {activated ? (
          <section className="mx-auto max-w-xl rounded-2xl border border-emerald-500/40 bg-panel p-8 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" aria-hidden />
            <h1 className="mt-4 text-2xl font-bold text-ink">
              Your 30-day free trial is active{params.school ? ` for ${params.school}` : ""}!
            </h1>
            <p className="mt-2 text-sm text-ink-2">
              Home field <span className="font-mono font-semibold text-ink">{params.icao || "configured"}</span> is provisioned on our flat-rate plan (${PRICE_MONTHLY}/mo after the trial).
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                href="/dispatch"
                className="inline-flex h-12 items-center justify-center rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-500"
              >
                Open Dispatch and Ramp Ops
              </Link>
              <Link
                href="/setup-help"
                className="inline-flex h-12 items-center justify-center rounded-xl border border-line bg-canvas px-5 text-sm font-semibold text-ink-2 hover:text-ink"
              >
                Send us your lists, we&apos;ll set it up
              </Link>
            </div>
          </section>
        ) : (
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              {params.canceled === "1" && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
                  Checkout was canceled. Your details are still ready below whenever you want to start your 30-day free trial.
                </div>
              )}

              <div className="space-y-3">
                <p className="font-mono text-xs font-semibold uppercase tracking-widest text-emerald-400">
                  Built for Flight Schools and Flying Clubs
                </p>
                <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
                  Stop paying per aircraft for flight school dispatch.
                </h1>
                <p className="text-base leading-relaxed text-ink-2">
                  Run your entire dispatch grid, live ramp readiness, Hobbs/tach check-ins, METAR/TAF weather checks, and squawk board for one flat monthly price.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-line bg-panel p-4">
                  <CalendarCheck className="h-5 w-5 text-emerald-400" aria-hidden />
                  <h2 className="mt-2 text-sm font-bold text-ink">Tap-to-Book Dispatch and Calendar</h2>
                  <p className="mt-1 text-xs text-ink-3">Schedule aircraft and CFIs in seconds with automatic calendar invites, email confirmations and phone notifications.</p>
                </div>
                <div className="rounded-xl border border-line bg-panel p-4">
                  <ClipboardCheck className="h-5 w-5 text-emerald-400" aria-hidden />
                  <h2 className="mt-2 text-sm font-bold text-ink">Live Flight Line and Check-In</h2>
                  <p className="mt-1 text-xs text-ink-3">Mobile ramp view with one-tap post-flight Hobbs/tach logging and real-time fleet readiness.</p>
                </div>
                <div className="rounded-xl border border-line bg-panel p-4">
                  <Wrench className="h-5 w-5 text-emerald-400" aria-hidden />
                  <h2 className="mt-2 text-sm font-bold text-ink">Photo Squawks and Grounding</h2>
                  <p className="mt-1 text-xs text-ink-3">Log discrepancies with photos from the ramp and automatically flag grounded tails before preflight.</p>
                </div>
                <div className="rounded-xl border border-line bg-panel p-4">
                  <CloudSun className="h-5 w-5 text-emerald-400" aria-hidden />
                  <h2 className="mt-2 text-sm font-bold text-ink">Live METAR/TAF Weather</h2>
                  <p className="mt-1 text-xs text-ink-3">Current conditions, radar, and flight categories for your airports, right beside the schedule.</p>
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-panel-2 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Flat-Rate School Pricing</p>
                    <p className="mt-1 text-2xl font-extrabold text-ink">
                      $0 today <span className="text-sm font-normal text-ink-3">for 30 days</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-emerald-300">{`$${PRICE_MONTHLY}/mo flat rate`}</p>
                    <p className="text-xs text-ink-3">Unlimited aircraft</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <TrialSignupForm />
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
