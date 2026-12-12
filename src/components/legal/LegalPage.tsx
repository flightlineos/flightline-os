import Link from "next/link";
import { Plane } from "lucide-react";

export const LEGAL = {
  business: "FlightLine OS",
  email: "support@flightlineos.com",
  site: "flightlineos.com",
  state: "Wisconsin",
  updated: "December 12, 2026",
};

/** Shared frame for /privacy and /terms: readable width, plain styling, links to each other. */
export default function LegalPage({ title, intro, children }: { title: string; intro: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="border-b border-line bg-panel/70">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <Link href="/" className="flex items-center gap-2 font-bold tracking-tight"><Plane className="h-5 w-5 text-emerald-400" aria-hidden /> FlightLine OS</Link>
          <nav className="flex gap-4 text-xs font-semibold text-ink-2">
            <Link href="/terms" className="hover:text-ink">Terms</Link>
            <Link href="/privacy" className="hover:text-ink">Privacy</Link>
          </nav>
        </div>
      </header>
      <main className="legal mx-auto max-w-3xl px-4 py-10 text-[15px] leading-relaxed text-ink-2">
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">{title}</h1>
        <p className="mt-1 text-sm text-ink-3">Last updated {LEGAL.updated}</p>
        <div className="mt-6 space-y-4 [&_a]:text-emerald-400 [&_a:hover]:underline [&_strong]:text-ink">{intro}</div>
        <div className="mt-8 space-y-8 [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_h3]:mb-1 [&_h3]:mt-4 [&_h3]:font-semibold [&_h3]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_p]:mt-3 [&_strong]:text-ink [&_ul]:mt-3 [&_ul]:space-y-1.5 [&_a]:text-emerald-400 [&_a:hover]:underline">
          {children}
        </div>
      </main>
      <footer className="border-t border-line py-6 text-center text-xs text-ink-3">
        {LEGAL.business} · <a href={`mailto:${LEGAL.email}`} className="hover:text-ink">{LEGAL.email}</a>
      </footer>
    </div>
  );
}
