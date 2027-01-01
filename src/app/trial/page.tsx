import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarCheck, CheckCircle2, CreditCard, NotebookPen, Plane, ShieldAlert } from "lucide-react";
import { PRICE_BASE, PRICE_PRO } from "@/lib/saas/plans";
import VisitTracker from "@/components/VisitTracker";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Start your free 30-day trial · Flightline",
  description: "Set up your flight school on Flightline free for 30 days, then from $99/mo. Month to month, cancel online anytime.",
  alternates: { canonical: "/trial" },
};

export default async function TrialPage({
  searchParams,
}: {
  searchParams: Promise<{ activated?: string; school?: string; icao?: string }>;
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
              Home field <span className="font-mono font-semibold text-ink">{params.icao || "configured"}</span> is set up. Nothing is charged for 30 days.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                href="/dispatch"
                className="inline-flex h-12 items-center justify-center rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-500"
              >
                Open Dispatch and Ramp Ops
              </Link>
            </div>
          </section>
        ) : (
          <div className="space-y-10 lg:space-y-14">
            <section className="mx-auto max-w-3xl text-center lg:py-6">
              <p className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> 30-Day Free Trial
              </p>
              <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink sm:text-5xl">Put your flight school on autopilot.</h1>
              <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-ink-2 sm:text-lg">
                Scheduling, automatic billing, online payments, maintenance and training records in one app. You can be up and running the same afternoon. An AI setup helper answers your questions along the way.
              </p>
              <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                <Link href="/trial/start" className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-8 text-base font-bold text-canvas hover:bg-emerald-400">
                  Start free trial <ArrowRight className="h-5 w-5" aria-hidden />
                </Link>
                <Link href="/demo" className="inline-flex min-h-[52px] items-center justify-center rounded-xl border border-line bg-panel px-8 text-base font-bold text-ink hover:border-emerald-500">
                  Start demo
                </Link>
              </div>
              <p className="mt-3 text-sm text-ink-3">{`$0 today, then from $${PRICE_BASE}/mo. $${PRICE_PRO}/mo for 5+ airplanes.`}</p>
            </section>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-line bg-panel p-4">
                <CreditCard className="h-5 w-5 text-emerald-400" aria-hidden />
                <h2 className="mt-2 text-sm font-bold text-ink">Every flight billed at check-in</h2>
                <p className="mt-1 text-xs text-ink-3">Enter the Hobbs and the student&apos;s bill, receipt and balance are done. Students pay by card from their phone.</p>
              </div>
              <div className="rounded-xl border border-line bg-panel p-4">
                <CalendarCheck className="h-5 w-5 text-emerald-400" aria-hidden />
                <h2 className="mt-2 text-sm font-bold text-ink">Scheduling students book themselves</h2>
                <p className="mt-1 text-xs text-ink-3">One dispatch board for every airplane and instructor, with confirmations, reminders and calendar invites sent for you.</p>
              </div>
              <div className="rounded-xl border border-line bg-panel p-4">
                <NotebookPen className="h-5 w-5 text-emerald-400" aria-hidden />
                <h2 className="mt-2 text-sm font-bold text-ink">Lesson notes &amp; checkride progress</h2>
                <p className="mt-1 text-xs text-ink-3">Notes reach the student after every flight, and every student sees how close they are to their checkride.</p>
              </div>
              <div className="rounded-xl border border-line bg-panel p-4">
                <ShieldAlert className="h-5 w-5 text-emerald-400" aria-hidden />
                <h2 className="mt-2 text-sm font-bold text-ink">Squawks, groundings &amp; endorsements</h2>
                <p className="mt-1 text-xs text-ink-3">Grounding squawks lock the airplane. Expired solo endorsements and medicals block solo flights.</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
