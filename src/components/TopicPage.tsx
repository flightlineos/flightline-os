import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Plane } from "lucide-react";
import VisitTracker from "@/components/VisitTracker";
import { PRICE_BASE, PRICE_PRO, TRIAL_DAYS } from "@/lib/saas/plans";
import { TOPICS, type Topic } from "@/lib/landing/topics";

const BASE = (process.env.APP_URL || "https://flightlineos.com").replace(/\/+$/, "");

export function topicMetadata(t: Topic): Metadata {
  return {
    title: t.title,
    description: t.description,
    alternates: { canonical: `/${t.slug}` },
    openGraph: { type: "website", siteName: "Flightline", title: t.title, description: t.description, url: `/${t.slug}` },
    twitter: { card: "summary_large_image", title: t.title, description: t.description },
  };
}

/** One search topic page: answer the search, then the demo and the trial. */
export default function TopicPage({ t }: { t: Topic }) {
  const ld = [
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: t.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
    {
      "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Flightline", item: `${BASE}/` },
        { "@type": "ListItem", position: 2, name: t.nav, item: `${BASE}/${t.slug}` },
      ],
    },
  ];
  const others = TOPICS.filter((o) => o.slug !== t.slug);
  return (
    <div className="min-h-screen text-ink">
      <VisitTracker path={`/${t.slug}`} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight text-ink">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400 sm:h-9 sm:w-9"><Plane className="h-5 w-5" aria-hidden /></span>
            <span className="whitespace-nowrap text-base sm:text-lg">Flightline <span className="text-emerald-400">OS</span></span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link href="/connect" className="inline-flex items-center whitespace-nowrap rounded-xl border border-line bg-panel px-3 py-2 text-xs font-bold text-ink hover:border-emerald-400/50">Sign In</Link>
            <Link href="/trial/start" className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-500 px-3 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 sm:px-4 sm:text-sm"><span className="sm:hidden">Try free</span><span className="hidden sm:inline">Start Free Trial</span><ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
        </div>
      </header>

      <main>
        <section className="border-b border-line py-12 sm:py-16">
          <div className="mx-auto max-w-3xl px-4 text-center sm:px-6">
            <p className="text-xs font-bold uppercase tracking-wider text-sky-400">{t.eyebrow}</p>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-5xl">{t.h1}</h1>
            <p className="mx-auto mt-5 max-w-2xl text-base text-ink-2 sm:text-lg">{t.intro}</p>
            <Ctas />
          </div>
        </section>

        <div className="mx-auto max-w-3xl space-y-10 px-4 py-12 sm:px-6">
          {t.sections.map((s) => (
            <section key={s.h2}>
              <h2 className="text-2xl font-extrabold tracking-tight">{s.h2}</h2>
              <p className="mt-3 text-base leading-relaxed text-ink-2 sm:text-lg">{s.body}</p>
              {s.bullets && (
                <ul className="mt-4 space-y-2">
                  {s.bullets.map((b) => <li key={b} className="flex items-start gap-2 text-ink-2"><Check className="mt-1 h-4 w-4 shrink-0 text-vfr" aria-hidden />{b}</li>)}
                </ul>
              )}
            </section>
          ))}

          <section className="liquid-glass rounded-3xl p-6 sm:p-8">
            <h2 className="text-2xl font-extrabold tracking-tight">All of Flightline, priced by fleet size</h2>
            <p className="mt-3 text-ink-2">Scheduling, automatic billing, online payments, maintenance tracking and training records, all kept up to date by one check-in. <strong className="text-ink">${PRICE_BASE}/mo</strong> for up to 4 airplanes, or <strong className="text-ink">${PRICE_PRO}/mo</strong> for 5 or more, with unlimited instructors and students. Free for {TRIAL_DAYS} days, month to month.</p>
          </section>

          <section aria-labelledby="topic-faq">
            <h2 id="topic-faq" className="text-2xl font-extrabold tracking-tight">Questions</h2>
            <dl className="mt-4 space-y-4">
              {t.faq.map((f) => (
                <div key={f.q} className="rounded-2xl border border-line bg-panel p-4">
                  <dt className="font-bold">{f.q}</dt>
                  <dd className="mt-1 text-ink-2">{f.a}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="text-center">
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">See it for yourself in 5 seconds.</h2>
            <p className="mx-auto mt-3 max-w-xl text-ink-2">Click around a busy demo school: check in a flight, send lesson notes, ground an airplane. No credit card, no sales call.</p>
            <Ctas />
          </section>
        </div>
      </main>

      <footer className="border-t border-line py-8 text-sm text-ink-3">
        <div className="mx-auto max-w-6xl space-y-3 px-4 sm:px-6">
          <nav aria-label="More about Flightline" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/" className="hover:text-ink">Flightline home</Link>
            <Link href="/switching" className="hover:text-ink">Switching to Flightline</Link>
            {others.map((o) => <Link key={o.slug} href={`/${o.slug}`} className="hover:text-ink">{o.nav}</Link>)}
          </nav>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/terms" className="hover:text-ink">Terms</Link>
            <Link href="/privacy" className="hover:text-ink">Privacy</Link>
            <a href="mailto:support@flightlineos.com" className="hover:text-ink">support@flightlineos.com</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Ctas() {
  return (
    <div className="mt-7 flex flex-col items-center gap-3">
      <Link href="/demo" className="inline-flex w-full max-w-md items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-8 py-4 text-base font-extrabold text-slate-950 shadow-xl shadow-emerald-500/25 hover:bg-emerald-400">Try the live demo <ArrowRight className="h-5 w-5" aria-hidden /></Link>
      <Link href="/trial/start" className="inline-flex w-full max-w-md items-center justify-center gap-2 rounded-2xl border border-line bg-panel px-8 py-3.5 text-sm font-bold text-ink hover:border-emerald-500">Or start your {TRIAL_DAYS}-day free trial</Link>
      <p className="text-xs text-ink-2"><span className="font-bold text-vfr">Free for {TRIAL_DAYS} days</span> • then from <strong className="text-ink">${PRICE_BASE}/mo</strong> • cancel anytime online</p>
    </div>
  );
}
