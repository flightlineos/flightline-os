import type { Metadata } from "next";
import { isFounder, founderKey } from "@/lib/founder/session";
import { HQ_TZ, loadHq, type HqData, type HqSchool } from "@/lib/founder/load";
import { STEP_LABEL, GUIDE_STEPS } from "@/lib/demo/guide";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "FlightLine HQ", robots: { index: false, follow: false } };

const ERRORS: Record<string, string> = {
  wrong: "That password isn't right.",
  locked: "Too many tries. Wait 15 minutes and try again.",
  blocked: "That sign-in came from another site. Open flightlineos.com/hq and try again.",
  off: "The founder password isn't set up yet. Add FOUNDER_KEY in Vercel (at least 20 characters), then redeploy.",
};

export default async function HqPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (!(await isFounder())) return <SignIn error={error && ERRORS[error] ? ERRORS[error] : !founderKey() ? ERRORS.off : null} />;
  const d = await loadHq();
  return <Dashboard d={d} />;
}

function SignIn({ error }: { error: string | null }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-6 text-ink">
      <h1 className="text-2xl font-extrabold">FlightLine HQ</h1>
      <p className="mt-1 text-sm text-ink-3">Founder dashboard.</p>
      <form action="/api/hq/login" method="post" className="mt-6 space-y-3">
        <label htmlFor="hq-pw" className="block text-sm font-medium text-ink-2">Founder password</label>
        <input id="hq-pw" name="password" type="password" required autoComplete="current-password" className="h-12 w-full rounded-lg border border-line bg-panel px-3 text-base" />
        {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
        <button type="submit" className="h-12 w-full rounded-lg bg-emerald-500 font-bold text-canvas hover:bg-emerald-400">Sign in</button>
      </form>
    </main>
  );
}

// ---------------------------------------------------------------------------------------------
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "–");
const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: HQ_TZ, month: "short", day: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: HQ_TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
function ago(iso: string | null, now: number): string {
  if (!iso) return "never";
  const m = Math.round((now - Date.parse(iso)) / 60000);
  if (m < 60) return `${Math.max(1, m)}m ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}
const mail = (email: string, subject: string) => `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}`;

type Todo = { tone: "hot" | "warn" | "info"; text: string; detail: string; href?: string; cta?: string };

function todos(d: HqData, now: number): Todo[] {
  const t: Todo[] = [];
  for (const s of d.customers.filter((c) => c.status === "past_due")) {
    t.push({ tone: "warn", text: `${s.name}'s payment failed`, detail: "Stripe will retry, but a short note helps them fix the card.", href: s.email ? mail(s.email, "Your FlightLine payment") : undefined, cta: "Email" });
  }
  for (const s of d.trials.filter((x) => x.daysLeft !== null && x.daysLeft >= 0 && x.daysLeft <= 7)) {
    t.push({ tone: "warn", text: `${s.name}'s trial ends in ${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"}`, detail: `${s.flights30} flights checked in · setup ${s.setupDone}/${s.setupTotal}`, href: s.email ? mail(s.email, "Your FlightLine trial") : undefined, cta: "Email" });
  }
  for (const l of d.leads.filter((x) => x.steps.includes("checkin") && !x.startedTrial && now - Date.parse(x.createdAt) < 7 * 86_400_000)) {
    t.push({ tone: "hot", text: `${l.firstName} checked in a flight in the demo`, detail: `${l.email} · ${ago(l.createdAt, now)} · no trial yet`, href: mail(l.email, "Your FlightLine demo"), cta: "Email" });
  }
  for (const s of d.trials.filter((x) => x.setupDone < 3 && now - Date.parse(x.createdAt) > 3 * 86_400_000)) {
    t.push({ tone: "info", text: `${s.name} is stuck on setup`, detail: `${s.setupDone}/${s.setupTotal} done · next: ${s.nextSetup ?? "-"}`, href: s.email ? mail(s.email, "Need a hand setting up FlightLine?") : undefined, cta: "Offer help" });
  }
  for (const s of d.customers.filter((x) => !x.lastFlightAt || now - Date.parse(x.lastFlightAt) > 14 * 86_400_000)) {
    t.push({ tone: "warn", text: `${s.name} hasn't checked in a flight in 2+ weeks`, detail: `Last flight ${ago(s.lastFlightAt, now)}. Quiet schools cancel.`, href: s.email ? mail(s.email, "Checking in from FlightLine") : undefined, cta: "Email" });
  }
  const fresh = d.feedback.filter((f) => f.status === "new").length;
  if (fresh) t.push({ tone: "info", text: `${fresh} new feedback message${fresh === 1 ? "" : "s"}`, detail: "See Feedback below." });
  return t;
}

function Dashboard({ d }: { d: HqData }) {
  const now = Date.parse(d.generatedAt);
  const r = d.revenue;
  const goalMonthly = r.goalYearly / 12;
  const list = todos(d, now);
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 pb-16 text-ink md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">FlightLine HQ</h1>
          <p className="text-sm text-ink-3">Updated {timeFmt.format(now)} · Central time</p>
        </div>
        <div className="flex gap-2">
          <a href="/hq" className="inline-flex min-h-[40px] items-center rounded-lg border border-line bg-panel px-3 text-sm font-semibold">Refresh</a>
          <form action="/api/hq/logout" method="post"><button className="min-h-[40px] rounded-lg border border-line bg-panel px-3 text-sm font-semibold">Sign out</button></form>
        </div>
      </header>

      {d.warnings.length > 0 && (
        <div role="alert" className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-100">
          <p className="font-semibold">Some numbers couldn&apos;t load:</p>
          <ul className="mt-1 list-disc pl-5">{d.warnings.slice(0, 6).map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}

      {/* ---- goal */}
      <section aria-labelledby="hq-goal" className="liquid-glass rounded-2xl p-5">
        <h2 id="hq-goal" className="text-xs font-bold uppercase tracking-wider text-ink-3">Monthly recurring revenue</h2>
        <p className="mt-1 font-mono text-4xl font-extrabold">{usd(r.mrr)}<span className="text-lg font-semibold text-ink-3">/mo</span></p>
        <p className="mt-1 text-sm text-ink-2">{usd(r.arr)} a year · goal {usd(r.goalYearly)} a year ({usd(goalMonthly)}/mo)</p>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-panel-2" role="img" aria-label={`${pct(r.mrr, goalMonthly)} of the yearly goal`}>
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (r.mrr / goalMonthly) * 100)}%` }} />
        </div>
        <p className="mt-2 text-sm font-semibold text-ink">
          {r.schoolsToGoal === 0 ? "Goal reached." : `${r.schoolsToGoal} more paying school${r.schoolsToGoal === 1 ? "" : "s"} at $249/mo to reach the goal.`}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Paying schools" value={String(r.paying)} />
          <Tile label="In trial" value={String(r.trialing)} sub={r.trialing ? `${usd(r.trialPipeline)}/mo if they all stay` : undefined} />
          <Tile label="Payment failed" value={String(r.pastDue)} warn={r.pastDue > 0} />
          <Tile label="Canceled" value={String(r.canceled)} />
        </div>
      </section>

      {/* ---- to-do */}
      <section aria-labelledby="hq-todo">
        <h2 id="hq-todo" className="text-lg font-bold">Do today <span className="text-sm font-normal text-ink-3">· {list.length || "nothing"}</span></h2>
        {list.length === 0 ? (
          <p className="mt-2 rounded-xl border border-line bg-panel p-4 text-sm text-ink-2">Nothing needs you right now. Hot demo leads, trials ending, stuck setups, failed payments and quiet schools show up here.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {list.map((t, i) => (
              <li key={i} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${t.tone === "hot" ? "border-emerald-500/40 bg-emerald-500/10" : t.tone === "warn" ? "border-amber-400/40 bg-amber-400/10" : "border-line bg-panel"}`}>
                <div className="min-w-0">
                  <p className="font-semibold"><span className="mr-2 rounded bg-black/30 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-ink-2">{t.tone === "hot" ? "Hot lead" : t.tone === "warn" ? "Needs you" : "FYI"}</span>{t.text}</p>
                  <p className="mt-0.5 break-words text-sm text-ink-3">{t.detail}</p>
                </div>
                {t.href && <a href={t.href} className="inline-flex min-h-[40px] items-center rounded-lg bg-emerald-500 px-3 text-sm font-bold text-canvas hover:bg-emerald-400">{t.cta}</a>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---- funnel */}
      <section aria-labelledby="hq-funnel">
        <h2 id="hq-funnel" className="text-lg font-bold">Last 30 days</h2>
        <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-5">
          <Tile label="Demos started" value={String(d.funnel30.demos)} sub={`${d.allTime.demos} all time`} />
          <Tile label="Checked in a flight" value={String(d.funnel30.checkedIn)} sub={`${pct(d.funnel30.checkedIn, d.funnel30.demos)} of demos`} />
          <Tile label="Finished the guide" value={String(d.funnel30.finished)} sub={`${pct(d.funnel30.finished, d.funnel30.demos)} of demos`} />
          <Tile label="Trials started" value={String(d.funnel30.trials)} sub={`${d.allTime.trials} all time`} />
          <Tile label="Trials that paid" value={d.funnel30.trialToPaidAllTime === null ? "–" : `${Math.round(d.funnel30.trialToPaidAllTime * 100)}%`} sub="all time, of trials that ended" />
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <Bars title="Demos started per day" days={d.daily.map((x) => ({ date: x.date, n: x.demos }))} unit="demo" />
          <Bars title="Trials started per day" days={d.daily.map((x) => ({ date: x.date, n: x.trials }))} unit="trial" />
        </div>
      </section>

      {/* ---- demo leads */}
      <section aria-labelledby="hq-leads">
        <h2 id="hq-leads" className="text-lg font-bold">Demo leads <span className="text-sm font-normal text-ink-3">· last 30 days</span></h2>
        {d.leads.length === 0 ? <Empty text="No demos in the last 30 days." /> : (
          <Table head={["Who", "When", "Tried in the demo", "Trial?"]}>
            {d.leads.map((l, i) => (
              <tr key={i} className="border-t border-line">
                <td className="p-2"><p className="font-semibold">{l.firstName}</p><a href={mail(l.email, "Your FlightLine demo")} className="break-all text-xs text-emerald-400 hover:underline">{l.email}</a></td>
                <td className="whitespace-nowrap p-2 text-ink-2">{ago(l.createdAt, now)}</td>
                <td className="p-2 text-ink-2">
                  <span className="font-mono font-semibold text-ink">{l.steps.length}/5</span>{" "}
                  {l.steps.length ? GUIDE_STEPS.filter((s) => l.steps.includes(s)).map((s) => STEP_LABEL[s]).join(", ") : <span className="text-ink-3">just looked</span>}
                </td>
                <td className="p-2">{l.startedTrial ? <span className="font-semibold text-emerald-400">Yes</span> : <span className="text-ink-3">No</span>}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      {/* ---- trials */}
      <section aria-labelledby="hq-trials">
        <h2 id="hq-trials" className="text-lg font-bold">Schools in trial</h2>
        {d.trials.length === 0 ? <Empty text="No schools in trial right now." /> : (
          <Table head={["School", "Days left", "Setup", "Flights (30d)", "People & fleet"]}>
            {d.trials.map((s) => (
              <tr key={s.tenantKey} className="border-t border-line">
                <SchoolCell s={s} />
                <td className={`p-2 font-mono ${s.daysLeft !== null && s.daysLeft <= 7 ? "font-bold text-amber-300" : ""}`}>{s.daysLeft === null ? "–" : s.daysLeft < 0 ? "ended" : s.daysLeft}</td>
                <td className="p-2"><span className="font-mono font-semibold">{s.setupDone}/{s.setupTotal}</span>{s.nextSetup && <p className="text-xs text-ink-3">Next: {s.nextSetup}</p>}</td>
                <td className="p-2 font-mono">{s.flights30}</td>
                <td className="p-2 text-ink-2">{s.students} students · {s.instructors} CFIs · {s.aircraft} aircraft</td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      {/* ---- customers */}
      <section aria-labelledby="hq-customers">
        <h2 id="hq-customers" className="text-lg font-bold">Paying schools <span className="text-sm font-normal text-ink-3">· least active first</span></h2>
        {d.customers.length === 0 ? <Empty text="No paying schools yet." /> : (
          <Table head={["School", "Status", "Flights (30d)", "Last flight", "People & fleet", "Card payments"]}>
            {d.customers.map((s) => (
              <tr key={s.tenantKey} className="border-t border-line">
                <SchoolCell s={s} />
                <td className="p-2">{s.status === "past_due" ? <span className="font-bold text-amber-300">Payment failed</span> : "Active"}</td>
                <td className="p-2 font-mono">{s.flights30}</td>
                <td className="whitespace-nowrap p-2 text-ink-2">{ago(s.lastFlightAt, now)}</td>
                <td className="p-2 text-ink-2">{s.students} students · {s.instructors} CFIs · {s.aircraft} aircraft</td>
                <td className="p-2 text-ink-2">{s.paymentsOn ? "On" : "Off"}</td>
              </tr>
            ))}
          </Table>
        )}
        {d.lost.length > 0 && <p className="mt-2 text-sm text-ink-3">Canceled: {d.lost.map((s) => s.name).join(", ")}</p>}
      </section>

      {/* ---- feedback */}
      <section aria-labelledby="hq-feedback">
        <h2 id="hq-feedback" className="text-lg font-bold">Feedback from schools</h2>
        {d.feedback.length === 0 ? <Empty text="No feedback yet." /> : (
          <ul className="mt-2 space-y-2">
            {d.feedback.map((f, i) => (
              <li key={i} className="rounded-xl border border-line bg-panel p-3">
                <p className="text-xs text-ink-3"><span className="font-bold uppercase tracking-wide text-ink-2">{f.category}</span> · {f.school ?? "Unknown school"} · {f.who ?? "someone"} ({f.role}) · {ago(f.createdAt, now)}{f.status === "new" && <span className="ml-2 rounded bg-emerald-500/20 px-1.5 font-bold text-emerald-300">new</span>}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm">{f.message}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function Tile({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${warn ? "border-amber-400/40 bg-amber-400/10" : "border-line bg-panel"}`}>
      <p className="text-xs text-ink-3">{label}</p>
      <p className="mt-0.5 font-mono text-2xl font-bold">{value}</p>
      {sub && <p className="text-xs text-ink-3">{sub}</p>}
    </div>
  );
}

function SchoolCell({ s }: { s: HqSchool }) {
  return (
    <td className="p-2">
      <p className="font-semibold">{s.name}</p>
      {s.email ? <a href={mail(s.email, "FlightLine")} className="break-all text-xs text-emerald-400 hover:underline">{s.email}</a> : <p className="text-xs text-ink-3">no email</p>}
    </td>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="mt-2 overflow-x-auto rounded-xl border border-line bg-panel">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead><tr className="text-xs uppercase tracking-wide text-ink-3">{head.map((h) => <th key={h} className="p-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const Empty = ({ text }: { text: string }) => <p className="mt-2 rounded-xl border border-line bg-panel p-4 text-sm text-ink-3">{text}</p>;

/** One series of daily counts: thin bars on a baseline, hover (title) shows the day and count. */
function Bars({ title, days, unit }: { title: string; days: { date: string; n: number }[]; unit: string }) {
  const max = Math.max(1, ...days.map((x) => x.n));
  const total = days.reduce((s, x) => s + x.n, 0);
  const label = (x: { date: string; n: number }) => `${dayFmt.format(Date.parse(`${x.date}T18:00:00Z`))}: ${x.n} ${unit}${x.n === 1 ? "" : "s"}`;
  return (
    <figure className="rounded-xl border border-line bg-panel p-3">
      <figcaption className="flex items-baseline justify-between text-sm"><span className="font-semibold">{title}</span><span className="font-mono text-ink-3">{total} total · max {max}</span></figcaption>
      <div className="mt-3 flex h-24 items-end gap-[2px] border-b border-line" role="img" aria-label={`${title}: ${total} in 30 days`}>
        {days.map((x) => (
          <div key={x.date} title={label(x)} className="group flex h-full flex-1 items-end">
            <div className={`w-full rounded-t-[4px] ${x.n ? "bg-emerald-500 group-hover:bg-emerald-300" : "bg-transparent"}`} style={{ height: x.n ? `${Math.max(6, (x.n / max) * 100)}%` : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-ink-3"><span>{dayFmt.format(Date.parse(`${days[0].date}T18:00:00Z`))}</span><span>Today</span></div>
    </figure>
  );
}
