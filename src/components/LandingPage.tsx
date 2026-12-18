"use client";

import LocalWeatherMap, { type LocalPayload } from "@/components/dispatch/LocalWeatherMap";
import { toLandingWeather, type LandingWeather } from "@/lib/weather/landing";
import DemoDispatchBoard from "@/components/landing/DemoDispatchBoard";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarCheck, Check, CheckCircle2, ChevronDown, ClipboardCheck, GraduationCap, Mail, NotebookPen, Plane, ShieldAlert, ShieldCheck, Sparkles, Wallet, Wrench, X } from "lucide-react";
import DemoCheckIn from "@/components/landing/DemoCheckIn";
import { PRICE_MONTHLY } from "@/lib/saas/founding-offer";
import VisitTracker from "@/components/VisitTracker";

const LEAKS = [
  { problem: "Flights that never get billed", cost: "A busy day, a missed slip, and a $250 flight is gone for good.", fix: "Checking in a flight charges the student automatically at your aircraft and instructor rates." },
  { problem: "Balances that keep growing", cost: "Students fly on credit and you chase them for weeks.", fix: "Students see their balance and pay by card from their phone. The money goes straight to your Stripe account." },
  { problem: "The phone never stops", cost: "\"Am I still on for tomorrow?\" \"What do I owe?\" \"Can I move my lesson?\"", fix: "Booking confirmations, changes, day-before reminders and receipts go out by email on their own." },
  { problem: "A squawk that didn't get passed on", cost: "A grounded airplane goes out because the note was on a clipboard.", fix: "Grounding squawks lock the airplane on the dispatch board until maintenance clears it." },
];

const STEPS = [
  { title: "Start your trial", body: "Create your school in two minutes. No setup fee, no sales call." },
  { title: "Add airplanes, people & rates", body: "Enter your fleet, instructors and students, and an hourly rate for each. Everyone gets a welcome email with their sign-in." },
  { title: "Fly. It bills itself.", body: "Students book, fly and pay. Check-in charges their account and emails the receipt. Connect Stripe to take cards." },
];

const FEATURE_GROUPS = [
  { title: "Get paid", icon: Wallet, items: ["Automatic charges at check-in (Hobbs or tach, wet or dry)", "Student accounts with live balances", "Online card payments to your own Stripe", "Itemized receipts by email", "Payments, credits and refunds tracked"] },
  { title: "Run the day", icon: CalendarCheck, items: ["Dispatch board for every airplane and instructor", "Students book their own flights", "Live METAR/TAF weather and radar", "Weather holds in one tap", "Flights show up in Google, Apple or Outlook Calendar", "Instructors block time from their other calendars", "Phone app for students and instructors, with notifications"] },
  { title: "Train better", icon: GraduationCap, items: ["Lesson notes sent to the student after every flight", "\"Last time\" notes before every lesson", "Checkride progress on every student's phone", "Prior hours count for transfer students", "Flight log download for the student's logbook", "Stalled students flagged before they quit"] },
  { title: "Stay safe & legal", icon: Wrench, items: ["Squawks logged from the ramp, with photos", "Grounding squawks block dispatch", "Solo endorsement and medical expirations tracked", "Solo flights blocked when either has expired", "100-hour and annual countdowns"] },
  { title: "Fewer questions", icon: Mail, items: ["Booking, change and cancel emails with calendar invites", "Day-before flight reminders", "Phone notifications for bookings and weather holds", "Self-serve password reset", "Roles for admins, dispatchers, CFIs and students"] },
];

const FIT_YES = [
  "Run a Part 61 school, flying club or rental operation",
  "Have roughly 2 to 25 aircraft",
  "Want flights billed and paid without a bookkeeper",
  "Want students and renters to book and pay on their own",
];
const FIT_NO = [
  "Need Part 141 syllabus tracking and stage-check records",
];

const INCLUDED = [
  "Unlimited aircraft", "Unlimited instructors & students", "Automatic flight billing", "Online card payments",
  "Dispatch board & live weather", "Squawks & maintenance tracking", "Lesson notes & endorsement tracking", "Checkride progress for every student", "Email confirmations & reminders", "Support from the founder",
];

const FAQ = [
  { q: "How long does setup take?", a: "Most schools are running the same afternoon. Import your students and airplanes from a spreadsheet, set an hourly rate for each, and you're ready. Or send us your lists in any format, even an export from your old software, and we'll set it up for you." },
  { q: "Is there a contract?", a: "No. It's month to month. Admins can update the card, see invoices or cancel online from the Billing page at any time." },
  { q: "Where does the students' money go?", a: "Straight to your own Stripe account, then to your bank. FlightLine never holds your money. Stripe's standard card processing fees apply." },
  { q: "Is there a phone app?", a: "Yes. Students and instructors add FlightLine to their phone's home screen in one tap. It opens full screen with its own icon and sends notifications for bookings, weather holds and reminders. It works on computers too." },
  { q: "Does it keep training records?", a: "Every flight can have lesson notes: what was covered, what to work on, and what's next. They go to the student and show up on their next flight. Each student's hours count toward the Private Pilot requirements automatically, and they can download their flight log. FlightLine also tracks endorsements and medicals with their expiration dates. The endorsement signed in the student's logbook is still the official one, and FlightLine isn't built for Part 141 stage-check records." },
  { q: "Will my instructors and students actually use it?", a: "They don't have to install anything or learn much. Everyone gets a welcome email with their sign-in, and it works on any phone or computer. Students use it because it's where their lesson notes, progress and bill are. Instructors use it because it tells them what happened last time and their notes take 30 seconds." },
  { q: "How is this different from a scheduling app?", a: "Most scheduling apps are built around the calendar. FlightLine is built around what happens after a flight lands: the bill, the receipt, the payment, the maintenance hours and the lesson notes all come from one check-in. No separate billing spreadsheet, maintenance log or training binder to keep in sync." },
  { q: "Can students still pay at the front desk?", a: "Yes. Record cash, check or card payments in a couple of taps, and they show on the student's account and balance right away." },
  { q: "What if I have more airplanes later?", a: "Adding airplanes doesn't change your price. Unlimited aircraft, instructors and students are included." },
  { q: "Is our data safe and private?", a: "Every school's data is kept separate and checked by automated tests, connections are encrypted, and passwords are never stored in readable form. Card numbers never touch FlightLine; Stripe handles them." },
  { q: "What happens after the 30-day trial?", a: "If you stay, your card is charged the monthly price on day 31. If you cancel before then, you pay nothing." },
];

/** The landing board shows one field's live weather (La Crosse, WI). */
const ICAO = "KLSE";

const CATEGORY_TEXT: Record<LandingWeather["flightCategory"], string> = {
  VFR: "text-vfr",
  MVFR: "text-mvfr",
  IFR: "text-ifr",
  LIFR: "text-lifr",
  UNKNOWN: "text-ink-3",
};


export default function LandingPage() {
  const [signInOpen, setSignInOpen] = useState(false);
  const signInRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (signInRef.current && !signInRef.current.contains(e.target as Node)) setSignInOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);
  const [wxLoading, setWxLoading] = useState(true);
  const [wx, setWx] = useState<LandingWeather | null>(null);
  const handleWeather = useCallback(
    (payload: LocalPayload | null) => {
      setWx(toLandingWeather(ICAO, payload));
      setWxLoading(false);
    },
    []
  );

  return (
    <div className="min-h-screen text-ink">
      <VisitTracker path="/" />
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight text-ink">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 sm:h-9 sm:w-9 bg-emerald-500/15 text-emerald-400"><Plane className="h-5 w-5" aria-hidden /></span>
            <span className="whitespace-nowrap text-base sm:text-lg">FlightLine <span className="text-emerald-400">OS</span></span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <div ref={signInRef} className="relative inline-block text-left"><button type="button" onClick={() => setSignInOpen((v) => !v)} aria-expanded={signInOpen} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-line bg-panel px-3 py-2 text-xs font-bold text-ink transition hover:border-emerald-400/50 hover:bg-panel-2"><span>Sign In</span><span className="text-[10px] text-ink-3">{signInOpen ? "▲" : "▼"}</span></button>{signInOpen && (<div className="absolute right-0 z-50 mt-2 w-60 rounded-2xl border border-line bg-panel p-2 shadow-2xl"><div className="px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-3">Choose Portal</div><a href="/connect?role=student&next=%2Fstudent" onClick={() => setSignInOpen(false)} className="mt-1 flex flex-col rounded-xl px-3 py-2.5 text-left transition hover:bg-panel-2"><span className="text-xs font-bold text-ink">Student</span><span className="text-[11px] text-ink-3">Schedule, check-in &amp; weather</span></a><a href="/connect?role=school&next=%2Fdispatch" onClick={() => setSignInOpen(false)} className="mt-1 flex flex-col rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2.5 text-left transition hover:bg-emerald-500/20"><span className="text-xs font-bold text-vfr">School</span><span className="text-[11px] text-ink-2">Dispatch, fleet, squawks &amp; CFIs</span></a></div>)}</div>
            <Link href="/trial" className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-500 px-3 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 sm:px-4 sm:text-sm"><span className="sm:hidden">Try free</span><span className="hidden sm:inline">Start Free Trial</span><ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
        </div>
      </header>
      <section className="border-b border-line py-12 sm:py-16">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="text-center lg:text-left">
            <div className="liquid-glass-pill mb-5 inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-400/10 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-sky-400"><Sparkles className="h-3.5 w-3.5" aria-hidden /><span>For flight schools &amp; flying clubs</span></div>
            <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-5xl">Put your flight school on autopilot.</h1>
            <p className="mx-auto mt-5 max-w-xl text-base text-ink-2 sm:text-lg lg:mx-0">Scheduling, billing, payments, maintenance and training records in one app, all kept up to date every time a flight is checked in.</p>
            <div className="mt-7 flex flex-col items-center gap-3 lg:items-start">
              <Link href="/trial" className="inline-flex w-full max-w-md items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-8 py-4 text-base font-extrabold text-slate-950 shadow-xl shadow-emerald-500/25 hover:bg-emerald-400"><span>Start my 30-day free trial</span><ArrowRight className="h-5 w-5" aria-hidden /></Link>
              <Link href="/demo" className="inline-flex w-full max-w-md items-center justify-center gap-2 rounded-2xl border border-line bg-panel px-8 py-3.5 text-sm font-bold text-ink hover:border-emerald-500">Click around a live demo school first</Link>
              <p className="text-xs text-ink-2"><span className="font-bold text-vfr">Free for 30 days</span> • then <strong className="text-ink">${PRICE_MONTHLY}/mo</strong> flat • unlimited aircraft &amp; people • cancel anytime online</p>
            </div>
            <ul className="mx-auto mt-6 grid max-w-md gap-2 text-left text-sm text-ink-2 sm:grid-cols-2 lg:mx-0">
              {["Automatic flight billing", "Lesson notes & checkride progress", "Endorsement & squawk locks", "Online card payments"].map((t) => (
                <li key={t} className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-vfr" aria-hidden />{t}</li>
              ))}
            </ul>
          </div>
          <div className="mx-auto w-full max-w-md lg:max-w-none">
            <DemoCheckIn />
            <p className="mt-2 text-center text-xs text-ink-3">The real billing math from the app, running on its own. <Link href="/demo" className="font-semibold text-vfr hover:underline">Try it yourself in the live demo</Link></p>
          </div>
        </div>
      </section>

      <section aria-labelledby="leaks" className="border-b border-line py-14 sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 id="leaks" className="text-center text-2xl font-extrabold text-ink sm:text-4xl">Where flight schools quietly lose money</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-sm text-ink-2 sm:text-base">None of these show up on a P&amp;L. All of them cost you every month.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {LEAKS.map((l) => (
              <div key={l.problem} className="rounded-2xl border border-line bg-panel p-5">
                <p className="flex items-start gap-2 font-bold text-ink"><X className="mt-0.5 h-5 w-5 shrink-0 text-ifr" aria-hidden />{l.problem}</p>
                <p className="mt-1 pl-7 text-sm text-ink-3">{l.cost}</p>
                <p className="mt-3 flex items-start gap-2 border-t border-line pt-3 text-sm text-ink-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-vfr" aria-hidden /><span>{l.fix}</span></p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section id="demo" className="border-b border-line py-14">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="text-center">
            <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-vfr">The real app, live</span>
            <h2 className="mt-3 text-3xl font-extrabold text-ink sm:text-4xl">Run the whole day from one screen</h2>
            <p className="mx-auto mt-2 max-w-2xl text-sm text-ink-2">Live weather for the field and the board your CFIs and dispatchers use, running on its own. This is the same screen you get on day one of your trial.</p>
            <Link href="/demo" className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-vfr hover:underline">Open the full demo school: book, check in, bill <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
          <div className="liquid-glass mt-8 rounded-3xl p-4 sm:p-6">
            <div className="rounded-2xl border border-line bg-canvas/95 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span className="whitespace-nowrap font-mono text-xs font-bold uppercase text-ink">Live Weather Feed</span><span className="hidden font-mono text-[10px] font-normal text-ink-3 sm:inline">aviationweather.gov</span>
                  {wx && <span className={`whitespace-nowrap rounded-md border border-line bg-panel px-2 py-0.5 font-mono text-[11px] font-bold ${CATEGORY_TEXT[wx.flightCategory]}`}>{wx.station} • {wx.flightCategory}</span>}
                  {wxLoading && <span className="font-mono text-[11px] text-ink-3">Updating…</span>}
                </div>
                <span className="font-mono text-[11px] text-ink-3">La Crosse, WI</span>
              </div>
              {wx ? (
                <>
                  <p className="mt-3 rounded-xl border border-line bg-panel px-3 py-2 font-mono text-xs text-ink-2">{wx.rawMetar}</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-3 font-mono text-xs">
                    <div className="rounded-xl border border-line bg-panel/70 px-3 py-2"><span className="text-ink-3">WIND: </span><strong className="text-ink">{wx.wind}</strong></div>
                    <div className="rounded-xl border border-line bg-panel/70 px-3 py-2"><span className="text-ink-3">VIS / CLG: </span><strong className="text-ink">{wx.visibility} • {wx.ceiling}</strong></div>
                    <div className="rounded-xl border border-line bg-panel/70 px-3 py-2"><span className="text-ink-3">TEMP / DEW: </span><strong className="text-ink">{wx.tempDew}</strong></div>
                  </div>
                </>
              ) : (
                !wxLoading && (
                  <p role="status" className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 font-mono text-xs text-amber-200">
                    No current observation for {ICAO}. Check aviationweather.gov before flying.
                  </p>
                )
              )}
            </div>
            <div inert className="mt-4 select-none overflow-hidden rounded-2xl border border-line bg-canvas/70"><LocalWeatherMap icao={ICAO} onData={handleWeather} onSelectAirport={() => undefined} /></div>
            <div className="mt-4">
              <DemoDispatchBoard />
            </div>
        </div>
      </div></section>

      <section aria-labelledby="teach" className="border-b border-line py-14 sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 id="teach" className="text-center text-2xl font-extrabold text-ink sm:text-4xl">Your instructors and students will love it too</h2>
          <div className="mx-auto mt-6 grid max-w-4xl gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-sky-400/30 bg-sky-400/[0.05] p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-sky-300">Instructors</p>
              <p className="mt-1 text-sm text-ink-2">Walk into every lesson knowing exactly what happened last time, finish the lesson notes in 30 seconds from their phone, and see every lesson in the calendar they already use.</p>
            </div>
            <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.05] p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">Students</p>
              <p className="mt-1 text-sm text-ink-2">Book, pay, and see their lesson notes and checkride progress from their phone, so they always know what&apos;s next and what they&apos;re paying for.</p>
            </div>
          </div>
          <p className="mx-auto mt-4 max-w-2xl text-center text-base font-semibold text-ink">Happy students keep flying. Happy instructors stay.</p>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-line bg-panel p-5 sm:p-6">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300"><NotebookPen className="h-4 w-4" aria-hidden /> Lesson notes</p>
              <h3 className="mt-2 text-xl font-extrabold text-ink sm:text-2xl">&ldquo;What did we do last time?&rdquo; Your instructors never have to ask again.</h3>
              <p className="mt-2 text-sm text-ink-2">After the flight, the instructor taps what was covered and writes one line on what to work on and what&apos;s next. It takes about 30 seconds. The student gets it on their phone and by email, and whoever flies with them next sees it before they walk out to the airplane.</p>
              <div aria-hidden className="mt-4 rounded-xl border border-sky-400/30 bg-sky-400/[0.06] p-3 text-sm">
                <p className="text-xs font-bold uppercase tracking-wide text-sky-300">Last time</p>
                <p className="mt-0.5 text-xs text-ink-3">Tue, Dec 8 · with Maria Ortiz · N172SP</p>
                <p className="mt-2 flex flex-wrap gap-1">{["Steep turns", "Slow flight", "Power-off stalls"].map((c) => <span key={c} className="rounded-md bg-panel px-1.5 py-0.5 text-xs font-medium text-ink">{c}</span>)}</p>
                <p className="mt-2"><span className="font-semibold text-amber-200">Work on: </span><span className="text-ink">Holding altitude in steep turns (±100 ft)</span></p>
                <p className="mt-1"><span className="font-semibold text-emerald-300">Next: </span><span className="text-ink">Power-on stalls, then pattern work</span></p>
              </div>
            </div>
            <div className="rounded-2xl border border-line bg-panel p-5 sm:p-6">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-300"><ShieldAlert className="h-4 w-4" aria-hidden /> Endorsements &amp; medicals</p>
              <h3 className="mt-2 text-xl font-extrabold text-ink sm:text-2xl">FlightLine won&apos;t let a student fly solo on an expired endorsement.</h3>
              <p className="mt-2 text-sm text-ink-2">Record each student&apos;s solo endorsement and medical once. FlightLine shows what expires in the next two weeks, flags solo flights on the dispatch board, and won&apos;t book a solo flight past the day either one runs out. Renewing takes one tap.</p>
              <div aria-hidden className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">
                <p className="flex items-start gap-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /><span><span className="font-semibold">Can&apos;t book this solo flight.</span> Riya&apos;s solo endorsement expired Dec 10, before this flight. A CFI can renew it on the Training page.</span></p>
              </div>
              <p className="mt-3 text-xs text-ink-3">FlightLine tracks the endorsement your CFI signs in the logbook. The logbook is still the official record.</p>
            </div>
            <div className="rounded-2xl border border-line bg-panel p-5 sm:p-6 md:col-span-2">
              <div className="grid gap-5 md:grid-cols-2 md:items-center">
                <div>
                  <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300"><GraduationCap className="h-4 w-4" aria-hidden /> Checkride progress</p>
                  <h3 className="mt-2 text-xl font-extrabold text-ink sm:text-2xl">Your students always know how close they are to their checkride.</h3>
                  <p className="mt-2 text-sm text-ink-2">Every flight they check in counts toward the Private Pilot requirements on its own: total, dual, solo, cross-country, night, instrument and landings. Students see their progress on their phone, you see who&apos;s close and who has stalled, and transfer students start with the hours they already have.</p>
                </div>
                <div aria-hidden className="rounded-xl border border-line bg-canvas/60 p-4">
                  <div className="flex items-baseline justify-between"><p className="text-sm font-bold text-ink">Private Pilot progress</p><p className="font-mono text-xl font-bold text-ink">68%</p></div>
                  <div className="mt-1.5 h-2 rounded-full bg-panel-2"><div className="h-full w-[68%] rounded-full bg-emerald-500" /></div>
                  <ul className="mt-3 space-y-2 text-sm">
                    {([["Total flight time", "34.9 / 40 hr", 87, false], ["Solo cross-country", "5.0 / 5 hr", 100, true], ["Night training", "1.4 / 3 hr", 47, false], ["Instrument training", "3.0 / 3 hr", 100, true]] as const).map(([l, v, pct, done]) => (
                      <li key={l}>
                        <div className="flex justify-between gap-2"><span className="flex items-center gap-1.5 text-ink">{done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}{l}</span><span className="font-mono text-xs text-ink-2">{v}</span></div>
                        <div className="mt-0.5 h-1.5 rounded-full bg-panel-2"><div className={`h-full rounded-full ${done ? "bg-emerald-500" : "bg-sky-400"}`} style={{ width: `${pct}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="how" className="border-b border-line py-14 sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 id="how" className="text-center text-2xl font-extrabold text-ink sm:text-4xl">Up and running in an afternoon</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {STEPS.map((st, i) => (
              <li key={st.title} className="rounded-2xl border border-line bg-panel p-5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500 font-mono text-sm font-bold text-slate-950">{i + 1}</span>
                <p className="mt-3 font-bold text-ink">{st.title}</p>
                <p className="mt-1 text-sm text-ink-2">{st.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="features" className="border-b border-line py-14 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 id="features" className="text-center text-2xl font-extrabold text-ink sm:text-4xl">Everything in one place, one price</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FEATURE_GROUPS.map((g) => (
              <div key={g.title} className="rounded-2xl border border-line bg-panel p-5">
                <p className="flex items-center gap-2 font-bold text-ink"><g.icon className="h-5 w-5 text-emerald-400" aria-hidden />{g.title}</p>
                <ul className="mt-3 space-y-2 text-sm text-ink-2">
                  {g.items.map((it) => <li key={it} className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-vfr" aria-hidden /><span>{it}</span></li>)}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="founder" className="border-b border-line py-14 sm:py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <div className="liquid-glass rounded-3xl p-6 sm:p-10">
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-400">From the founder</p>
            <h2 id="founder" className="mt-2 text-2xl font-extrabold text-ink sm:text-4xl">I built the software I wished my flight school had</h2>
            <div className="mt-6 space-y-4 text-base leading-relaxed text-ink-2 sm:text-lg">
              <p>When I started flight training, I fell for the flying fast. The first time the wheels left the runway, I was hooked.</p>
              <p>But the more lessons I took, the more I noticed something that had nothing to do with the airplane. As a customer, the experience around the flying felt stuck in another decade.</p>
              <p>It started at the beginning of every lesson. I&apos;d sit down, and my instructor would ask the same question: <em className="text-ink">&ldquo;So&hellip; what did we do last time?&rdquo;</em></p>
              <p>And honestly? I wasn&apos;t always sure either. Whatever my instructor told me to work on, I had to carry around in my head until the next lesson. Sometimes that was a week later. You can guess how well that went.</p>
              <p>I&apos;d look at my logbook and wonder how close I really was to my checkride. I was putting in the hours and writing the checks, but I couldn&apos;t have told you what I&apos;d finished and what was still left. That&apos;s an uneasy feeling when you&apos;re spending this much on something you care about.</p>
              <p>Then came the end of every flight. Card out. Pay. A receipt that barely told me what I&apos;d paid for. If I wanted to know my balance, someone had to stop what they were doing and look it up.</p>
              <p>Booking was its own adventure. I&apos;d schedule a lesson with my instructor weeks ahead, forget to add an airplane, and show up to find none available. The software let me do it because it was old and buggy, and it couldn&apos;t keep the pieces together. Other days I&apos;d drive all the way out only to learn the lesson was off for weather or the airplane was down for maintenance. And every time I booked, I had to add the flight to my Google Calendar by hand, then fix it again whenever anything changed.</p>
              <p>None of this was the school&apos;s fault. The instructors were great. The airplanes were great. The people behind the counter were working hard to hold it all together.</p>
              <p className="text-xl font-extrabold text-ink sm:text-2xl">That&apos;s when it clicked: the problem wasn&apos;t the people. It was the tools they&apos;d been given.</p>
              <p>Every one of those frustrations came from the same place. Information lived in too many spots, and nothing talked to anything else. The schedule didn&apos;t know about the airplanes. The bill didn&apos;t know what happened in the lesson. The student didn&apos;t know anything until someone told them.</p>
              <p>So I asked a simple question: <em className="text-ink">what if one check-in could take care of all of it?</em></p>
              <p className="font-semibold text-ink">That question became FlightLine.</p>
              <p>Now, when a flight is checked in, everything else updates on its own. The student is billed automatically, with an itemized receipt showing airplane time and instructor time, line by line. Their balance is on their phone anytime. The instructor&apos;s notes on what was covered, what to work on and what&apos;s next go straight to the student, so there&apos;s nothing to memorize. Their progress toward the checkride updates requirement by requirement after every flight.</p>
              <p>The next time they fly, whoever is teaching sees exactly where they left off before they even walk out to the airplane. No more &ldquo;what did we do last time?&rdquo;</p>
              <p>You can&apos;t book a lesson without an airplane, and an airplane can&apos;t be double-booked. If the weather turns or an airplane is grounded, everyone finds out on their phone before they leave home. And every lesson lands in Google Calendar, Apple Calendar or Outlook on its own, and updates itself when anything changes. Nobody types anything in twice.</p>
              <p>Picture what that does to a flight school.</p>
              <p>Students show up prepared, knowing exactly what&apos;s next and why they&apos;re paying for it. Instructors spend the first ten minutes of a lesson teaching instead of piecing together the last one. And owners stop staying late to fix what the old software got wrong.</p>
              <p>Students who feel that kind of progress keep flying. Instructors who feel organized stay. And a school that runs like that grows.</p>
              <p>That&apos;s the flight school I wanted to train at.</p>
              <p className="text-xl font-extrabold text-ink sm:text-2xl">Now yours can be that school.</p>
            </div>
            <p className="mt-6 font-bold text-ink">Andrew Blexrud</p>
            <p className="text-sm text-ink-3">Founder, FlightLine</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="fit" className="border-b border-line py-14 sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 id="fit" className="text-center text-2xl font-extrabold text-ink sm:text-4xl">Is FlightLine right for you?</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-emerald-500/40 bg-panel p-6">
              <p className="font-bold text-vfr">A great fit if you…</p>
              <ul className="mt-3 space-y-2 text-sm text-ink-2">
                {FIT_YES.map((t) => <li key={t} className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-vfr" aria-hidden /><span>{t}</span></li>)}
              </ul>
            </div>
            <div className="rounded-2xl border border-line bg-panel p-6">
              <p className="font-bold text-ink-2">Probably not the right fit if you…</p>
              <ul className="mt-3 space-y-2 text-sm text-ink-3">
                {FIT_NO.map((t) => <li key={t} className="flex items-start gap-2"><X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span>{t}</span></li>)}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="pricing" className="border-b border-line py-14 sm:py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <div className="text-center">
            <h2 className="mt-3 text-3xl font-extrabold text-ink sm:text-4xl">One flat price. Unlimited everything.</h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-ink-2">No per-airplane fees, no per-user fees, no setup fee, no contract.</p>
          </div>
          <div className="liquid-glass mt-8 rounded-3xl p-6 sm:p-8">
            <div className="text-center">
              <div className="flex items-baseline justify-center gap-2">
                <span className="text-6xl font-extrabold tracking-tight text-ink">${PRICE_MONTHLY}</span><span className="text-ink-2">/month</span>
              </div>
              <p className="mt-2 text-sm text-ink-2">Flat rate for your whole school, after a 30-day free trial.</p>
              <p className="mt-1 text-sm text-ink-3">If it catches one unbilled flight a month, it has paid for itself.</p>
            </div>
            <ul className="mx-auto mt-6 grid max-w-xl gap-2 text-sm text-ink-2 sm:grid-cols-2">
              {INCLUDED.map((t) => <li key={t} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-vfr" aria-hidden /><span>{t}</span></li>)}
            </ul>
            <div className="mt-7 text-center">
              <Link href="/trial" className="inline-flex w-full max-w-md items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-6 py-4 text-base font-extrabold text-slate-950 shadow-xl shadow-emerald-500/25 hover:bg-emerald-400"><ClipboardCheck className="h-5 w-5" aria-hidden /><span>Start my 30-day free trial</span></Link>
              <p className="mt-2 text-xs text-ink-3">$0 today. You won&apos;t be charged until day 31, and you can cancel online before then.</p>
            </div>
            <div className="mt-6 flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm text-ink-2">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-vfr" aria-hidden />
              <span><strong className="text-ink">Two guarantees.</strong> Try everything free for 30 days. And if your first paid month isn&apos;t worth it, email us within 30 days of the charge and we&apos;ll refund it. No questions.</span>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="faq" className="border-b border-line py-14 sm:py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 id="faq" className="text-center text-2xl font-extrabold text-ink sm:text-4xl">Questions owners ask</h2>
          <div className="mt-8 divide-y divide-line rounded-2xl border border-line bg-panel">
            {FAQ.map((f) => (
              <details key={f.q} className="group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-ink">
                  {f.q}<ChevronDown className="h-5 w-5 shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <p className="mt-2 text-sm text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-3xl px-4 text-center sm:px-6">
          <h2 className="text-2xl font-extrabold text-ink sm:text-4xl">Spend your time growing your school, not chasing paperwork.</h2>
          <p className="mx-auto mt-3 max-w-xl text-ink-2">Set it up this afternoon. Your next flight bills itself.</p>
          <Link href="/trial" className="mt-6 inline-flex w-full max-w-md items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-8 py-4 text-base font-extrabold text-slate-950 shadow-xl shadow-emerald-500/25 hover:bg-emerald-400"><span>Start my 30-day free trial</span><ArrowRight className="h-5 w-5" aria-hidden /></Link>
          <p className="mt-2 text-xs text-ink-3">Free for 30 days • then ${PRICE_MONTHLY}/mo flat • cancel anytime online</p>
        </div>
      </section>
      <footer className="border-t border-line bg-panel/60 py-8 text-xs text-ink-3">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2 font-semibold text-ink-2"><Plane className="h-4 w-4 text-emerald-400" aria-hidden /><span>FlightLine OS</span></div>
          <div className="flex flex-wrap items-center gap-5"><Link href="/trial" className="hover:text-ink">30-Day Free Trial</Link><Link href="/demo" className="hover:text-ink">Live Demo</Link><Link href="/setup-help" className="hover:text-ink">We&apos;ll Set It Up</Link><Link href="/connect" className="hover:text-ink">School Sign In</Link><Link href="/terms" className="hover:text-ink">Terms</Link><Link href="/privacy" className="hover:text-ink">Privacy</Link><a href="mailto:support@flightlineos.com" className="hover:text-ink">support@flightlineos.com</a></div>
        </div>
      </footer>
      </div>
    
  );
}
