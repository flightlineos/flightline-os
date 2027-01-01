import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CreditCard, NotebookPen, Plane, Smartphone, Wrench } from "lucide-react";
import DemoStartForm from "@/components/demo/DemoStartForm";
import VisitTracker from "@/components/VisitTracker";

export const metadata: Metadata = {
  alternates: { canonical: "/demo" },
  title: "Try the live demo · Flightline",
  description: "Click around a busy flight school on Flightline: dispatch, check-in billing, maintenance and the student app. No credit card or sales call.",
};

const ERRORS: Record<string, string> = {
  busy: "Lots of people are trying the demo right now. Give it a few minutes and try again.",
  failed: "We couldn't build your demo school. Please try again.",
  expired: "That demo school has been deleted (they last a day). Open a fresh one below.",
  blocked: "Please open the demo from this page.",
  details: "Enter your first name and a valid email to open the demo.",
};

const TOUR = [
  { icon: CreditCard, title: "Check-in that bills itself", text: "Enter Hobbs, and the student's bill is done: airplane, instructor and balance." },
  { icon: NotebookPen, title: "Lesson notes in 30 seconds", text: "Tap what was covered, add what to work on next, and the student has it right away." },
  { icon: Wrench, title: "Ground an airplane", text: "Report a grounding squawk and watch the airplane lock on the dispatch board." },
  { icon: Smartphone, title: "The student's phone", text: "See booking, lesson notes, checkride progress and paying by card, the way students do." },
];

export default async function DemoPage({ searchParams }: { searchParams: Promise<{ error?: string; first?: string; email?: string }> }) {
  const { error, first, email } = await searchParams;
  return (
    <main className="min-h-dvh bg-canvas text-ink">
      <VisitTracker path="/demo" />
      <header className="border-b border-line bg-panel/70">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <Link href="/" className="flex items-center gap-2 font-bold tracking-tight"><Plane className="h-5 w-5 text-emerald-400" aria-hidden /> Flightline OS</Link>
          <Link href="/trial/start" className="text-xs font-semibold text-ink-2 hover:text-ink">Start a free trial</Link>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-4 py-12 text-center md:py-16">
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">See Flightline run a busy Part 61 flight school</h1>
        <p className="mx-auto mt-3 max-w-xl text-ink-2">
          We&apos;ll build you a private copy of Cedar Ridge Aviation: 4 airplanes, 3 instructors, 9 students, and a week of flights.
          A short guide walks you through the 5 things worth trying. Nothing is emailed or charged, and it&apos;s deleted after a day.
        </p>
        {error && ERRORS[error] && (
          <p role="alert" className="mx-auto mt-6 flex max-w-md items-start gap-2 rounded-lg bg-amber-500/15 p-3 text-left text-sm text-amber-100"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {ERRORS[error]}</p>
        )}
        <DemoStartForm firstName={first?.slice(0, 60)} email={email?.slice(0, 254)} />
        <ul className="mt-12 grid gap-3 text-left sm:grid-cols-2">
          {TOUR.map((t) => (
            <li key={t.title} className="rounded-xl border border-line bg-panel p-4">
              <t.icon className="h-5 w-5 text-emerald-400" aria-hidden />
              <p className="mt-2 font-semibold">{t.title}</p>
              <p className="mt-1 text-sm text-ink-2">{t.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
