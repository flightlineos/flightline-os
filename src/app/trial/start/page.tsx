import type { Metadata } from "next";
import Link from "next/link";
import { Plane } from "lucide-react";
import TrialSignupForm from "@/components/trial/TrialSignupForm";
import VisitTracker from "@/components/VisitTracker";

export const metadata: Metadata = {
  title: "Create your school account · Flightline",
  description: "Set up your flight school on Flightline free for 30 days, then from $99/mo. Month to month, cancel online anytime.",
  alternates: { canonical: "/trial" },
};

/** The signup form. Every "Start free trial" button leads here. */
export default function TrialStartPage() {
  return (
    <main className="min-h-dvh bg-canvas text-ink">
      <VisitTracker path="/trial" />
      <header className="border-b border-line bg-panel/70">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/" className="flex items-center gap-2 font-bold tracking-tight"><Plane className="h-5 w-5 text-emerald-400" aria-hidden /> Flightline OS</Link>
          <Link href="/connect" className="text-xs font-semibold text-ink-2 hover:text-ink">Existing school sign in</Link>
        </div>
      </header>
      <div className="mx-auto max-w-xl px-4 py-8 md:py-12">
        <TrialSignupForm />
        <p className="mt-4 text-center text-sm text-ink-2">
          Not ready yet? <Link href="/demo" className="font-semibold text-emerald-400 hover:text-emerald-300">Click around the live demo first →</Link>
        </p>
      </div>
    </main>
  );
}
