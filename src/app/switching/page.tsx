import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Download, Plane } from "lucide-react";
import VisitTracker from "@/components/VisitTracker";
import { AIRCRAFT_TEMPLATE, PEOPLE_TEMPLATE, parseTable } from "@/lib/import/table";
import { TOPICS } from "@/lib/landing/topics";
import { PRICE_BASE, PRICE_PRO, TRIAL_DAYS } from "@/lib/saas/plans";

const title = "Switch Your Flight School to Flightline | Import Templates";
const description = "Move your airplanes, students and instructors to Flightline from a spreadsheet. Download the templates, see what comes with you, and try it free for 30 days.";
export const metadata: Metadata = {
  title, description,
  alternates: { canonical: "/switching" },
  openGraph: { type: "website", siteName: "Flightline", title, description, url: "/switching" },
  twitter: { card: "summary_large_image", title, description },
};

const SHEETS = [
  { name: "Airplanes", file: "flightline-aircraft.csv", csv: AIRCRAFT_TEMPLATE, note: "Only the tail number is required." },
  { name: "Students and instructors", file: "flightline-people.csv", csv: PEOPLE_TEMPLATE, note: "Only a name and email are required." },
];

const STEPS = [
  { h: "Export your lists", p: "Get your airplanes and people out of your current software as a spreadsheet. If it can't export, fill in our templates." },
  { h: "Start your free trial", p: `Create your school in a few minutes. It's free for ${TRIAL_DAYS} days.` },
  { h: "Import and check", p: "Upload the file or paste the cells. You see every row before anything is saved, with any problems marked." },
  { h: "Set your rates and fly", p: "Set instructor rates, add inspection dates, then check in your first flight." },
];

const MOVES: { what: string; how: string; where: string }[] = [
  { what: "Students, instructors and dispatchers", how: "Spreadsheet", where: "People page, up to 500 rows at a time" },
  { what: "Airplanes, with Hobbs, tach and hourly rate", how: "Spreadsheet", where: "Fleet page" },
  { what: "100-hour, annual, ELT and transponder due dates", how: "Type in", where: "On each airplane's card" },
  { what: "Hours students flew before Flightline", how: "Type in", where: "Training page, counted toward the Private Pilot requirements" },
  { what: "Solo endorsements and medical dates", how: "Type in", where: "Training and People pages" },
  { what: "Balances students owe or have paid ahead", how: "Type in", where: "Add a charge or a credit to each student's account" },
  { what: "Old flights, invoices and lesson notes", how: "Stays behind", where: "Export a copy from your old software before you cancel it" },
];

const QUESTIONS = [
  { q: "Do I have to use your template?", a: "No. Use your own spreadsheet if the first row has column names. Flightline recognizes common ones, like \"Full name\", \"Cell phone\" and \"N-number\"." },
  { q: "Can I upload an Excel file?", a: "Save it as a CSV first, or copy the cells in Excel or Google Sheets and paste them in. Both work the same." },
  { q: "What if I import the same list twice?", a: "Nothing is doubled or overwritten. Airplanes and people already in Flightline are skipped." },
  { q: "Will my students get emails right away?", a: "Only if you want them to. When you import people, you choose whether each one is emailed a link to set their password." },
];

const sheetHref = (csv: string) => `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;

/** For schools moving from other software. Setup happens at a desk, so it's laid out for a computer first. */
export default function SwitchingPage() {
  return (
    <div className="min-h-screen text-ink">
      <VisitTracker path="/switching" />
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
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-14">
            <div>
              <h1 className="text-balance text-3xl font-extrabold tracking-tight sm:text-5xl">Switch to Flightline in an afternoon.</h1>
              <p className="mt-5 max-w-xl text-pretty text-base text-ink-2 sm:text-lg">Bring your airplanes, students and instructors over from a spreadsheet. Keep your current software running while you try it.</p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link href="/trial/start" className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-7 py-4 text-base font-extrabold text-slate-950 hover:bg-emerald-400">Start my free trial <ArrowRight className="h-5 w-5" aria-hidden /></Link>
                <Link href="/demo" className="inline-flex items-center justify-center rounded-2xl border border-line bg-panel px-7 py-4 text-base font-bold text-ink hover:border-emerald-500">Try the live demo</Link>
              </div>
              <p className="mt-4 text-pretty text-sm text-ink-2">Free for {TRIAL_DAYS} days, then ${PRICE_BASE}/mo for up to 4 airplanes or ${PRICE_PRO}/mo for 5 or more.</p>
            </div>
            <div id="templates" className="space-y-4">
              {SHEETS.map((s) => {
                const [head, ...rows] = parseTable(s.csv);
                return (
                  <div key={s.file} className="overflow-hidden rounded-2xl border border-line bg-panel">
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div><h2 className="font-bold">{s.name}</h2><p className="text-sm text-ink-2">{s.note}</p></div>
                      <a href={sheetHref(s.csv)} download={s.file} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/50 px-4 text-sm font-bold text-emerald-300 hover:bg-emerald-500/10"><Download className="h-4 w-4" aria-hidden /> Download template</a>
                    </div>
                    <div className="overflow-x-auto border-t border-line">
                      <table className="w-full whitespace-nowrap text-left text-sm">
                        <thead className="bg-panel-2 text-ink-2"><tr>{head.map((h) => <th key={h} scope="col" className="px-4 py-2 font-semibold">{h}</th>)}</tr></thead>
                        <tbody className="divide-y divide-line text-ink">{rows.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className="px-4 py-2 tabular-nums">{c}</td>)}</tr>)}</tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="border-b border-line py-12 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">How to switch</h2>
            <ol className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s.h}>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 font-extrabold text-slate-950" aria-hidden>{i + 1}</span>
                  <h3 className="mt-4 text-lg font-bold">{s.h}</h3>
                  <p className="mt-1.5 text-ink-2">{s.p}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-b border-line py-12 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">What comes with you</h2>
            <p className="mt-3 max-w-2xl text-ink-2">Your big lists import. You type in the rest, and you can do that as you go.</p>
            <table className="mt-7 w-full text-left">
              <thead className="hidden text-sm text-ink-2 sm:table-header-group"><tr className="border-b border-line"><th scope="col" className="py-3 pr-6 font-semibold">Your data</th><th scope="col" className="py-3 pr-6 font-semibold">How</th><th scope="col" className="py-3 font-semibold">Where</th></tr></thead>
              <tbody className="divide-y divide-line">
                {MOVES.map((m) => (
                  <tr key={m.what} className="block py-4 sm:table-row sm:py-0">
                    <th scope="row" className="block font-semibold sm:table-cell sm:py-4 sm:pr-6">{m.what}</th>
                    <td className={`block whitespace-nowrap font-semibold sm:table-cell sm:py-4 sm:pr-6 ${m.how === "Spreadsheet" ? "text-emerald-300" : "text-ink-2"}`}>{m.how === "Spreadsheet" && <Check className="mr-1.5 inline h-4 w-4" aria-hidden />}{m.how}</td>
                    <td className="block text-ink-2 sm:table-cell sm:py-4">{m.where}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="border-b border-line py-12 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Questions about switching</h2>
            <dl className="mt-7 grid gap-x-14 gap-y-8 md:grid-cols-2">
              {QUESTIONS.map((f) => <div key={f.q}><dt className="text-lg font-bold">{f.q}</dt><dd className="mt-1.5 text-ink-2">{f.a}</dd></div>)}
            </dl>
          </div>
        </section>

        <section className="py-14 text-center">
          <div className="mx-auto max-w-2xl px-4 sm:px-6">
            <h2 className="text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">Run a few real flights through it before you decide.</h2>
            <p className="mt-3 text-ink-2">Stuck on a step? Ask the AI setup helper inside Flightline, or email <a href="mailto:support@flightlineos.com" className="font-semibold text-emerald-300 hover:underline">support@flightlineos.com</a>.</p>
            <Link href="/trial/start" className="mt-7 inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-8 py-4 text-base font-extrabold text-slate-950 hover:bg-emerald-400">Start my free trial <ArrowRight className="h-5 w-5" aria-hidden /></Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-8 text-sm text-ink-3">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-x-5 gap-y-2 px-4 sm:px-6">
          <Link href="/" className="hover:text-ink">Flightline home</Link>
          {TOPICS.map((o) => <Link key={o.slug} href={`/${o.slug}`} className="hover:text-ink">{o.nav}</Link>)}
          <Link href="/terms" className="hover:text-ink">Terms</Link>
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
        </div>
      </footer>
    </div>
  );
}
