import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ArrowRight, Plane } from "lucide-react";
import { homeFor } from "@/lib/auth/landing";
import { trialTerms } from "@/lib/saas/access";
import { PLANS, TRIAL_DAYS } from "@/lib/saas/plans";
import { loadBillingOrg, syncIfPaid } from "@/lib/saas/subscription";
import { readBlockedSession, readSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your school's account · Flightline", robots: { index: false } };

/** The only page a school sees while its signup is unfinished or its subscription has ended. */
export default async function ActivatePage({ searchParams }: { searchParams: Promise<{ canceled?: string; error?: string }> }) {
  const params = await searchParams;
  const blocked = await readBlockedSession();
  if (!blocked) {
    const s = await readSession();
    redirect(s ? homeFor(s.appRole) : "/connect");
  }
  const { session } = blocked;
  const org = await loadBillingOrg({ tenantKey: session.locationId });
  if (!org?.block) redirect(homeFor(session.appRole));
  const admin = session.appRole === "admin";
  // They may have paid and Stripe's message is late or lost: ask Stripe before asking them for a card.
  if (admin && (await syncIfPaid(org, session.email).catch(() => "unknown")) === "open") redirect("/dashboard");

  const plan = PLANS[org.plan];
  const price = `$${plan.priceMonthly}/mo`;
  const terms = trialTerms(org.block, org.trialEndsAt, Date.now());
  const back = org.block === "canceled";
  const ends = terms.kind === "remaining" ? new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "America/Chicago" }).format(terms.endsAtMs) : "";
  const cost = terms.kind === "full" ? `You pay nothing today. After ${TRIAL_DAYS} days it's ${price}, and you can cancel online anytime before then.`
    : terms.kind === "remaining" ? `Your free trial still runs until ${ends}, so you pay nothing today. After that it's ${price}. Cancel online anytime.`
    : `${plan.name} is ${price}. Your card is charged today, then monthly. Cancel online anytime.`;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-4 text-ink">
      <div className="w-full max-w-md rounded-2xl border border-line bg-panel p-6 sm:p-8">
        <p className="flex items-center gap-2 text-sm font-bold"><Plane className="h-5 w-5 text-emerald-400" aria-hidden /> Flightline OS</p>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight">
          {!admin ? "Your school's account isn't active" : back ? "Welcome back" : "One step left"}
        </h1>
        {admin ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">
              {back
                ? `${org.name}'s subscription has ended. Your school's data is still here, so you can pick up where you left off.`
                : `${org.name} is set up. Add a card on Stripe's secure page to start your ${TRIAL_DAYS}-day free trial.`}
            </p>
            <p className="mt-3 rounded-xl border border-line bg-panel-2 p-3 text-sm text-ink-2">{cost}</p>
            {params.error === "1" && <p role="alert" className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">We couldn&apos;t open the payment page just now. Try again in a minute, or email support@flightlineos.com.</p>}
            {params.canceled === "1" && params.error !== "1" && <p role="status" className="mt-3 text-sm text-amber-200">You left the payment page before finishing. Nothing was charged.</p>}
            <form action="/api/billing/resume" method="post" className="mt-5">
              <button type="submit" className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 font-bold text-canvas hover:bg-emerald-400">
                {back ? "Restart my subscription" : "Start my free trial"} <ArrowRight className="h-5 w-5" aria-hidden />
              </button>
            </form>
          </>
        ) : (
          <p className="mt-2 text-sm leading-relaxed text-ink-2">Ask an admin at {org.name} to sign in and turn it back on. Your flights and records are still saved.</p>
        )}
        <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-sm text-ink-3">
          <a href="mailto:support@flightlineos.com" className="underline hover:text-ink">Get help</a>
          <form action="/api/auth/logout" method="post"><button type="submit" className="min-h-[40px] underline hover:text-ink">Sign out</button></form>
        </div>
      </div>
    </main>
  );
}
