import Link from "next/link";
import { AlertTriangle, ArrowRight, CalendarDays, CheckCircle2, ChevronRight, CircleAlert, Phone, Plane, Users, Wallet } from "lucide-react";
import AutoRefresh from "@/components/dispatch/AutoRefresh";
import { fmtDateLong, fmtTime } from "@/lib/dispatch/time";
import { change, type Headline } from "@/lib/dashboard/summary";
import type { DashboardData, FleetRow, TodayFlight } from "@/lib/dashboard/load";
import MoneyChart from "./MoneyChart";

const usd = (c: number) => (c < 0 ? "-" : "") + "$" + Math.round(Math.abs(c) / 100).toLocaleString("en-US");
const hrs = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const card = "liquid-glass min-w-0 rounded-2xl p-4";
// On the homepage nothing is clickable, and its links and headings shouldn't count as the homepage's own.
type Kit = { A: React.ComponentType<React.ComponentProps<typeof Link>>; H1: "h1" | "p"; H2: "h2" | "p" };
const APP: Kit = { A: Link, H1: "h1", H2: "h2" };
const PREVIEW: Kit = { A: ({ href: _href, children, className }) => <span className={className}>{children}</span>, H1: "p", H2: "p" };
const TYPE = { dual: "Dual", solo: "Solo", ground: "Ground", sim: "Sim" } as const;

function Tile({ kit: { A }, label, value, h, comparable, note, href }: { label: string; value: string; h?: Headline; comparable?: boolean; note?: string; href: string; kit: Kit }) {
  const c = h ? change(h, !!comparable) : null;
  return (
    <A href={href} className={`${card} group block hover:border-emerald-500/60`}>
      <p className="text-sm font-semibold text-ink-2">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums tracking-tight text-ink sm:text-3xl">{value}</p>
      <p className="mt-1 text-xs text-ink-3">
        {c ? <><span className={`font-semibold ${c.dir === "up" ? "text-emerald-300" : c.dir === "down" ? "text-amber-200" : "text-ink-2"}`}>{c.dir === "flat" ? "Same" : `${c.dir === "up" ? "Up" : "Down"} ${c.pct}%`}</span>{c.dir === "flat" ? " as" : " from"} the 30 days before</> : note ?? "Last 30 days"}
      </p>
    </A>
  );
}

function Head({ kit: { A, H2 }, icon: Icon, title, note, href, link }: { icon: typeof Plane; title: string; note?: string; href?: string; link?: string; kit: Kit }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <H2 className="flex min-w-0 items-center gap-2 text-base font-bold text-ink"><Icon className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden /> {title}{note && <span className="truncate text-sm font-normal text-ink-3">{note}</span>}</H2>
      {href && <A href={href} className="inline-flex min-h-[36px] shrink-0 items-center gap-0.5 text-sm font-semibold text-emerald-400 hover:underline">{link}<ChevronRight className="h-4 w-4" aria-hidden /></A>}
    </div>
  );
}

function flightState(f: TodayFlight, now: number): { text: string; cls: string } {
  if (f.status === "checked_in") return { text: "Checked in", cls: "text-emerald-300" };
  if (f.weatherHold) return { text: "Weather hold", cls: "text-amber-200" };
  if (f.endMs < now) return { text: "Needs check-in", cls: "text-amber-200" };
  if (f.startMs <= now) return { text: f.type === "ground" || f.type === "sim" ? "In progress" : "Out now", cls: "text-sky-300" };
  return { text: "Booked", cls: "text-ink-3" };
}

function FleetStatus({ a }: { a: FleetRow }) {
  if (a.status === "grounded") return <span className="font-semibold text-red-300">Grounded</span>;
  if (a.status === "maintenance") return <span className="font-semibold text-amber-200">In maintenance</span>;
  if (a.alert) return <span className={`font-semibold ${a.alert.tone === "red" ? "text-red-300" : "text-amber-200"}`}>{a.alert.text}</span>;
  return <span className="text-emerald-300">Ready</span>;
}

/** The owner's first page: what needs attention, today's flying, and the money. Every number links to where it's managed. */
export default function DashboardBoard({ data: d, firstName, hour, nowMs, setup, preview = false, chartWeek }: { data: DashboardData; firstName: string; hour: number; nowMs: number; setup?: React.ReactNode; /** Homepage animation. */ preview?: boolean; chartWeek?: number | null }) {
  const kit = preview ? PREVIEW : APP, { A, H1 } = kit;
  const left = d.todayFlights.filter((f) => f.status === "booked").length;
  const shown = d.todayFlights.length <= 5 ? d.todayFlights : [...d.todayFlights].sort((a, b) => Number(a.status === "checked_in") - Number(b.status === "checked_in") || a.startMs - b.startMs).slice(0, 5).sort((a, b) => a.startMs - b.startMs);
  const busiest = Math.max(1, ...d.weekAhead.map((w) => w.flights));
  return (
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <H1 className="text-xl font-bold text-ink">Good {hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}{firstName ? `, ${firstName}` : ""}</H1>
          <p className="text-sm text-ink-3">{fmtDateLong(d.today)}</p>
        </div>
        <div className="flex items-center gap-3">
          {!preview && <AutoRefresh />}
          <A href="/dispatch" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-canvas hover:bg-emerald-400">Open Dispatch <ArrowRight className="h-4 w-4" aria-hidden /></A>
        </div>
      </div>

      {setup}

      {/* A brand-new school gets its checklist, not a page of zeros. */}
      {!d.hasFlights ? <p className={`${card} text-sm text-ink-2`}>Once you book your first flight, this page shows today&apos;s flying, your revenue, outstanding balances, and anything that needs attention.</p> : <>
      {d.hasHistory ? (
        <section aria-label="Last 30 days" className="grid grid-cols-2 gap-3 @4xl:grid-cols-4">
          <Tile kit={kit} label="Billed in 30 days" value={usd(d.billed.now)} h={d.billed} comparable={d.comparable} note="After credits and discounts" href="/billing" />
          <Tile kit={kit} label="Collected in 30 days" value={usd(d.collected.now)} h={d.collected} comparable={d.comparable} note="Payments minus refunds" href="/billing" />
          <Tile kit={kit} label="Outstanding balances" value={usd(d.owedCents)} note={d.owingCount ? `${d.owingCount} ${d.owingCount === 1 ? "student" : "students"} with a balance` : "Everyone is paid up"} href="/billing" />
          <Tile kit={kit} label="Hours in 30 days" value={hrs(d.hours.now)} h={d.hours} comparable={d.comparable} note={`${d.flights.now} ${d.flights.now === 1 ? "flight" : "flights"}`} href="/maintenance" />
        </section>
      ) : (
        <p className={`${card} text-sm text-ink-2`}>Revenue, hours and balances show up here after your first check-in.</p>
      )}

      <div className="grid gap-4 @4xl:grid-cols-2">
        <section aria-label="Needs attention" className={card}>
          <Head kit={kit} icon={CircleAlert} title="Needs attention" />
          {d.attention.length === 0 ? (
            <p className="mt-3 flex items-center gap-2 text-sm text-ink-2"><CheckCircle2 className="h-5 w-5 text-emerald-400" aria-hidden /> Nothing needs you right now.</p>
          ) : (
            <ul className="mt-2 divide-y divide-white/10">
              {d.attention.map((a) => (
                <li key={a.key}>
                  <A href={a.href} className="group flex min-h-[56px] items-center gap-3 py-2">
                    <AlertTriangle className={`h-5 w-5 shrink-0 ${a.tone === "red" ? "text-red-400" : "text-amber-300"}`} aria-label={a.tone === "red" ? "Urgent" : "Soon"} />
                    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{a.title}</span><span className="block text-sm text-ink-2">{a.detail}</span></span>
                    <span className="inline-flex shrink-0 items-center text-sm font-semibold text-emerald-400 group-hover:underline">{a.cta}<ChevronRight className="h-4 w-4" aria-hidden /></span>
                  </A>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Today" className={card}>
          <Head kit={kit} icon={Plane} title="Today" note={d.todayFlights.length ? (left ? `${left} of ${d.todayFlights.length} still to check in` : "All checked in") : undefined} href="/dispatch" link="Schedule" />
          {d.todayFlights.length === 0 ? <p className="mt-3 text-sm text-ink-2">Nothing is booked today.</p> : (
            <ul className="mt-2 divide-y divide-white/10">
              {shown.map((f) => { const s = flightState(f, nowMs); return (
                <li key={f.id} className="flex min-h-[48px] items-center gap-3 py-2 text-sm">
                  <span className="w-[4.5rem] shrink-0 font-mono text-xs tabular-nums text-ink-2">{fmtTime(f.startMs, d.timezone)}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink">{f.studentName}</span><span className="block truncate text-xs text-ink-3">{[f.tail, TYPE[f.type], f.cfiName].filter(Boolean).join(" · ")}</span></span>
                  <span className={`shrink-0 text-xs font-semibold ${s.cls}`}>{s.text}</span>
                </li>
              ); })}
            </ul>
          )}
          {d.todayFlights.length > shown.length && <p className="mt-2 text-xs text-ink-3">and {d.todayFlights.length - shown.length} more on the schedule</p>}
        </section>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-3">
        {d.hasHistory && <section aria-label="Billed and collected by week" className={`${card} @4xl:col-span-2`}><MoneyChart weeks={d.weeks} active={chartWeek} /></section>}
        <section aria-label="Next 7 days" className={`${card} ${d.hasHistory ? "" : "@4xl:col-span-3"}`}>
          <Head kit={kit} icon={CalendarDays} title="Next 7 days" note={`${d.weekAhead.reduce((n, w) => n + w.flights, 0)} booked`} />
          <ul className="mt-2">
            {d.weekAhead.map((w, i) => (
              <li key={w.date}>
                <A href={`/dispatch?date=${w.date}`} className="group flex min-h-[36px] items-center gap-3 text-sm">
                  <span className="w-20 shrink-0 text-ink-2 group-hover:text-ink">{i === 0 ? "Today" : new Date(`${w.date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "")}</span>
                  <span aria-hidden className="h-2.5 flex-1 rounded-full bg-white/[0.06]"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${(w.flights / busiest) * 100}%` }} /></span>
                  <span className="w-6 shrink-0 text-right font-mono font-semibold tabular-nums text-ink">{w.flights}<span className="sr-only"> booked</span></span>
                </A>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-3">
        <section aria-label="Airplanes" className={`${card} @4xl:col-span-2`}>
          <Head kit={kit} icon={Plane} title="Airplanes" note="last 30 days" href="/maintenance" link="Fleet" />
          {d.fleet.length === 0 ? <p className="mt-3 text-sm text-ink-2">No airplanes yet. <A href="/maintenance" className="font-semibold text-emerald-400 underline">Add your first one</A>.</p> : (
            <table className="mt-2 w-full text-left text-sm">
              <thead className="text-xs text-ink-3"><tr><th className="py-2 font-semibold">Airplane</th><th className="py-2 pl-2 text-right font-semibold">Hours</th><th className="py-2 pl-2 text-right font-semibold">Billed</th><th className="hidden py-2 pl-2 text-right font-semibold sm:table-cell">To 100-hour</th><th className="hidden py-2 pl-6 font-semibold sm:table-cell">Status</th></tr></thead>
              <tbody className="divide-y divide-white/10 border-t border-white/10">
                {d.fleet.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5"><span className="font-mono font-bold text-ink">{a.tail}</span>{a.makeModel && <span className="hidden text-ink-3 md:inline"> {a.makeModel}</span>}<span className="block text-xs sm:hidden"><FleetStatus a={a} /></span></td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-ink">{hrs(a.hours)}</td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-ink">{usd(a.billedCents)}</td>
                    <td className="hidden py-2.5 pl-2 text-right font-mono tabular-nums text-ink-2 sm:table-cell">{a.hoursTo100 === null ? "Not set" : `${hrs(a.hoursTo100)} hr`}</td>
                    <td className="hidden py-2.5 pl-6 sm:table-cell"><FleetStatus a={a} />{a.openSquawks > 0 && <span className="block text-xs text-ink-3">{a.openSquawks} open {a.openSquawks === 1 ? "squawk" : "squawks"}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section aria-label="Outstanding balances" className={card}>
          <Head kit={kit} icon={Wallet} title="Outstanding balances" href="/billing" link="Billing" />
          {d.owing.length === 0 ? <p className="mt-3 text-sm text-ink-2">Everyone is paid up.</p> : (
            <ul className="mt-2 divide-y divide-white/10">
              {d.owing.map((s) => <li key={s.id}><A href={`/billing/students/${s.id}`} className="group flex min-h-[44px] items-center justify-between gap-3 text-sm"><span className="truncate font-semibold text-ink group-hover:underline">{s.name}</span><span className="font-mono font-semibold tabular-nums text-amber-200">{usd(s.balanceCents)}</span></A></li>)}
            </ul>
          )}
          {d.owingCount > d.owing.length && <p className="mt-2 text-xs text-ink-3">and {d.owingCount - d.owing.length} more</p>}
        </section>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-3">
        <section aria-label="Instructors" className={`${card} @4xl:col-span-2`}>
          <Head kit={kit} icon={Users} title="Instructors" note="last 30 days" href="/team" link="People" />
          {d.instructors.length === 0 ? <p className="mt-3 text-sm text-ink-2">No instructors yet.</p> : (
            <table className="mt-2 w-full text-left text-sm">
              <thead className="text-xs text-ink-3"><tr><th className="py-2 font-semibold">Instructor</th><th className="py-2 pl-2 text-right font-semibold">Hours taught</th><th className="py-2 pl-2 text-right font-semibold">Billed</th><th className="py-2 pl-2 text-right font-semibold">Next 7 days</th></tr></thead>
              <tbody className="divide-y divide-white/10 border-t border-white/10">
                {d.instructors.map((p) => <tr key={p.id}><td className="py-2.5 font-semibold text-ink">{p.name}</td><td className="py-2.5 pl-2 text-right font-mono tabular-nums text-ink">{hrs(p.hours)}</td><td className="py-2.5 pl-2 text-right font-mono tabular-nums text-ink">{usd(p.billedCents)}</td><td className="py-2.5 pl-2 text-right font-mono tabular-nums text-ink-2">{p.upcoming} booked</td></tr>)}
              </tbody>
            </table>
          )}
        </section>

        <section aria-label="Students to call" className={card}>
          <Head kit={kit} icon={Phone} title="Students to call" href="/training" link="Training" />
          <p className="mt-1 text-xs text-ink-3">No lesson in 14 days and nothing booked.</p>
          {d.toCall.length === 0 ? <p className="mt-3 text-sm text-ink-2">{d.activeStudents ? `All ${d.activeStudents} active students are flying or booked.` : "No students yet."}</p> : (
            <ul className="mt-2 divide-y divide-white/10">
              {d.toCall.slice(0, 5).map((s) => <li key={s.id} className="flex min-h-[44px] items-center justify-between gap-3 text-sm"><span className="truncate font-semibold text-ink">{s.name}</span><span className="shrink-0 text-xs text-ink-2">{s.daysSinceFlown === null ? "No recent lesson" : `${s.daysSinceFlown} days ago`}</span></li>)}
            </ul>
          )}
          {d.toCall.length > 5 && <p className="mt-2 text-xs text-ink-3">and {d.toCall.length - 5} more</p>}
        </section>
      </div>
      </>}
    </div>
  );
}
