import type { Metadata } from "next";
import { isFounder, founderKey } from "@/lib/founder/session";
import { HQ_TZ, loadHq, type HqData, type HqSchool } from "@/lib/founder/load";
import { PLANS } from "@/lib/saas/plans";
import { ago, buildTodos } from "@/lib/founder/todos";
import { STEP_LABEL, GUIDE_STEPS } from "@/lib/demo/guide";
import { setFeedbackStatus, setHidden } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "FlightLine HQ", robots: { index: false, follow: false } };

const ERRORS: Record<string, string> = {
  wrong: "That password isn't right.",
  locked: "Too many tries. Wait 15 minutes and try again.",
  blocked: "That sign-in came from another site. Open flightlineos.com/hq and try again.",
  off: "The founder password isn't set up yet. Add FOUNDER_KEY in Vercel (at least 20 characters), then redeploy.",
};

export default async function HqPage({ searchParams }: { searchParams: Promise<{ error?: string; hidden?: string }> }) {
  const { error, hidden } = await searchParams;
  if (!(await isFounder())) return <SignIn error={error && ERRORS[error] ? ERRORS[error] : !founderKey() ? ERRORS.off : null} />;
  const d = await loadHq({ showHidden: hidden === "1" });
  return <Dashboard d={d} showHidden={hidden === "1"} />;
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
const pct = (n: number, d: number) => (d && n <= d ? `${Math.round((n / d) * 100)}%` : "–");
/** "12% of visitors · " or nothing when it can't be worked out (e.g. demos from before visits were counted). */
const of = (n: number, d: number, what: string) => (d && n <= d ? `${pct(n, d)} of ${what} · ` : "");
const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: HQ_TZ, month: "short", day: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: HQ_TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const mail = (email: string, subject: string) => `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}`;
const CANCEL: Record<string, string> = {
  too_expensive: "Too expensive", missing_features: "Missing features", switched_service: "Switched to another product", unused: "Not using it enough",
  customer_service: "Customer service", too_complex: "Too complicated", low_quality: "Quality", other: "Other",
};

function Dashboard({ d, showHidden }: { d: HqData; showHidden: boolean }) {
  const now = Date.parse(d.generatedAt);
  const r = d.revenue;
  const goalMonthly = r.goalYearly / 12;
  const list = buildTodos(d, now);
  const f = d.funnel30;
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 pb-16 text-ink md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">FlightLine HQ</h1>
          <p className="text-sm text-ink-3">Updated {timeFmt.format(now)} · Central time</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(d.hiddenCount > 0 || showHidden) && (
            <a href={showHidden ? "/hq" : "/hq?hidden=1"} className="inline-flex min-h-[40px] items-center rounded-lg border border-line bg-panel px-3 text-sm font-semibold">
              {showHidden ? "Hide hidden" : `Show hidden (${d.hiddenCount})`}
            </a>
          )}
          <a href={showHidden ? "/hq?hidden=1" : "/hq"} className="inline-flex min-h-[40px] items-center rounded-lg border border-line bg-panel px-3 text-sm font-semibold">Refresh</a>
          <form action="/api/hq/logout" method="post"><button className="min-h-[40px] rounded-lg border border-line bg-panel px-3 text-sm font-semibold">Sign out</button></form>
        </div>
      </header>
      {showHidden && <p className="rounded-xl border border-line bg-panel p-3 text-sm text-ink-2">Showing hidden schools and people in the lists (marked “hidden”). They&apos;re still left out of every number.</p>}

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
          {r.schoolsToGoal === 0 ? "Goal reached." : `${r.schoolsToGoal} more Pro school${r.schoolsToGoal === 1 ? "" : "s"} at $249/mo to reach the goal (or 2.5 times as many at $99).`}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Tile label="Paying schools" value={String(r.paying)} />
          <Tile label="In trial" value={String(r.trialing)} sub={r.trialing ? `${usd(r.trialPipeline)}/mo if they all stay` : undefined} />
          <Tile label="Payment failed" value={String(r.pastDue)} warn={r.pastDue > 0} />
          <Tile label="Canceled" value={String(r.canceled)} />
          <Tile label="On Pro (paying + trial)" value={String(r.pro)} sub={`${r.base} on FlightLine $99 · ${r.movedUp30} moved up in 30 days`} />
          <Tile label="Card payments by students" value={usd(r.cardCents30 / 100)} sub="through schools, last 30 days" />
        </div>
      </section>

      {/* ---- to-do */}
      <section aria-labelledby="hq-todo">
        <h2 id="hq-todo" className="text-lg font-bold">Do today <span className="text-sm font-normal text-ink-3">· {list.length || "nothing"} · also emailed to you each morning</span></h2>
        {list.length === 0 ? (
          <p className="mt-2 rounded-xl border border-line bg-panel p-4 text-sm text-ink-2">Nothing needs you right now. App problems, hot demo leads, trials ending, stuck setups, failed payments and at-risk schools show up here.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {list.map((t, i) => (
              <li key={i} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${t.tone === "hot" ? "border-emerald-500/40 bg-emerald-500/10" : t.tone === "warn" ? "border-amber-400/40 bg-amber-400/10" : "border-line bg-panel"}`}>
                <div className="min-w-0">
                  <p className="font-semibold"><span className="mr-2 rounded bg-black/30 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-ink-2">{t.tone === "hot" ? "Hot lead" : t.tone === "warn" ? "Needs you" : "FYI"}</span>{t.text}</p>
                  <p className="mt-0.5 break-words text-sm text-ink-3">{t.detail}</p>
                </div>
                {t.email && <a href={mail(t.email, t.subject ?? "FlightLine")} className="inline-flex min-h-[40px] items-center rounded-lg bg-emerald-500 px-3 text-sm font-bold text-canvas hover:bg-emerald-400">{t.cta ?? "Email"}</a>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---- funnel */}
      <section aria-labelledby="hq-funnel">
        <h2 id="hq-funnel" className="text-lg font-bold">Last 30 days</h2>
        <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <Tile label="Visitors" value={String(f.visitors)} sub="landing, demo & trial pages" />
          <Tile label="Demos started" value={String(f.demos)} sub={`${of(f.demos, f.visitors, "visitors")}${d.allTime.demos} all time`} />
          <Tile label="Checked in a flight" value={String(f.checkedIn)} sub={`${pct(f.checkedIn, f.demos)} of demos`} />
          <Tile label="Finished the guide" value={String(f.finished)} sub={`${pct(f.finished, f.demos)} of demos`} />
          <Tile label="Trials started" value={String(f.trials)} sub={`${of(f.trials, f.visitors, "visitors")}${d.allTime.trials} all time`} />
          <Tile label="Trials that paid" value={f.trialToPaidAllTime === null ? "–" : `${Math.round(f.trialToPaidAllTime * 100)}%`} sub="all time, of trials that ended" />
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <Bars title="Visitors per day" days={d.daily.map((x) => ({ date: x.date, n: x.visitors }))} unit="visitor" />
          <Bars title="Demos started per day" days={d.daily.map((x) => ({ date: x.date, n: x.demos }))} unit="demo" />
          <Bars title="Trials started per day" days={d.daily.map((x) => ({ date: x.date, n: x.trials }))} unit="trial" />
        </div>
      </section>

      {/* ---- sources */}
      <section aria-labelledby="hq-sources">
        <h2 id="hq-sources" className="text-lg font-bold">Where they come from <span className="text-sm font-normal text-ink-3">· last 30 days (paying: all time)</span></h2>
        {d.sources.length === 0 ? <Empty text="No visits recorded yet. Sources appear as people visit the landing, demo and trial pages." /> : (
          <Table head={["Source", "Visitors", "Demos", "Trials", "Paying now"]}>
            {d.sources.map((s) => (
              <tr key={s.source} className="border-t border-line">
                <td className="p-2 font-semibold">{s.source === "unknown" ? <span className="text-ink-3">unknown (before tracking)</span> : s.source}</td>
                <td className="p-2 font-mono">{s.visitors}</td>
                <td className="p-2 font-mono">{s.demos}{s.visitors ? <span className="text-ink-3"> · {pct(s.demos, s.visitors)}</span> : null}</td>
                <td className="p-2 font-mono">{s.trials}</td>
                <td className="p-2 font-mono">{s.paying}</td>
              </tr>
            ))}
          </Table>
        )}
        <p className="mt-2 text-xs text-ink-3">Tag your links to see them here: add <code className="text-ink-2">?ref=reddit-post</code> or <code className="text-ink-2">?utm_source=facebook&amp;utm_campaign=wi-clubs</code> to any flightlineos.com link you share.</p>
      </section>

      {/* ---- demo leads */}
      <section aria-labelledby="hq-leads">
        <h2 id="hq-leads" className="text-lg font-bold">Demo leads <span className="text-sm font-normal text-ink-3">· last 30 days</span></h2>
        {d.leads.length === 0 ? <Empty text="No demos in the last 30 days." /> : (
          <Table head={["Who", "When", "Source", "Tried in the demo", "Trial?", ""]}>
            {d.leads.map((l, i) => (
              <tr key={i} className={`border-t border-line ${l.hidden ? "opacity-50" : ""}`}>
                <td className="p-2"><p className="font-semibold">{l.firstName}{l.hidden && <HiddenTag />}</p><a href={mail(l.email, "Your FlightLine demo")} className="break-all text-xs text-emerald-400 hover:underline">{l.email}</a></td>
                <td className="whitespace-nowrap p-2 text-ink-2">{ago(l.createdAt, now)}</td>
                <td className="p-2 text-ink-2">{l.source ?? "–"}</td>
                <td className="p-2 text-ink-2">
                  <span className="font-mono font-semibold text-ink">{l.steps.length}/5</span>{" "}
                  {l.steps.length ? GUIDE_STEPS.filter((s) => l.steps.includes(s)).map((s) => STEP_LABEL[s]).join(", ") : <span className="text-ink-3">just looked</span>}
                </td>
                <td className="p-2">{l.startedTrial ? <span className="font-semibold text-emerald-400">Yes</span> : <span className="text-ink-3">No</span>}</td>
                <td className="p-2 text-right"><HideButton kind="email" value={l.email} hidden={l.hidden} what={`everyone with ${l.email}`} /></td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      {/* ---- trials */}
      <section aria-labelledby="hq-trials">
        <h2 id="hq-trials" className="text-lg font-bold">Schools in trial</h2>
        {d.trials.length === 0 ? <Empty text="No schools in trial right now." /> : (
          <Table head={["School", "Days left", "Setup", "Flights (30d)", "People & fleet", "Source", ""]}>
            {d.trials.map((s) => (
              <tr key={s.tenantKey} className={`border-t border-line ${s.hidden ? "opacity-50" : ""}`}>
                <SchoolCell s={s} />
                <td className={`p-2 font-mono ${s.daysLeft !== null && s.daysLeft <= 7 ? "font-bold text-amber-300" : ""}`}>{s.daysLeft === null ? "–" : s.daysLeft < 0 ? "ended" : s.daysLeft}</td>
                <td className="p-2"><span className="font-mono font-semibold">{s.setupDone}/{s.setupTotal}</span>{s.nextSetup && <p className="text-xs text-ink-3">Next: {s.nextSetup}</p>}</td>
                <td className="p-2 font-mono">{s.flights30}</td>
                <td className="p-2 text-ink-2">{s.students} students · {s.instructors} CFIs · {s.aircraft} aircraft</td>
                <td className="p-2 text-ink-2">{s.source ?? "–"}</td>
                <td className="p-2 text-right"><HideButton kind="school" value={s.tenantKey} hidden={s.hidden} what={s.name} /></td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      {/* ---- customers */}
      <section aria-labelledby="hq-customers">
        <h2 id="hq-customers" className="text-lg font-bold">Paying schools <span className="text-sm font-normal text-ink-3">· least healthy first</span></h2>
        {d.customers.length === 0 ? <Empty text="No paying schools yet." /> : (
          <Table head={["School", "Health", "Flights (30d)", "Lesson notes", "Card payments", "Students flew", "Last flight", ""]}>
            {d.customers.map((s) => (
              <tr key={s.tenantKey} className={`border-t border-line ${s.hidden ? "opacity-50" : ""}`}>
                <SchoolCell s={s} />
                <td className="p-2" title={`Flying ${s.health.parts.flying}/25 · Lesson notes ${s.health.parts.notes}/25 · Online payments ${s.health.parts.payments}/25 · Students flying ${s.health.parts.students}/25`}>
                  <span className="font-mono font-bold">{s.health.score}</span>{" "}
                  <span className={s.health.label === "Healthy" ? "text-emerald-400" : s.health.label === "Watch" ? "text-amber-300" : "font-bold text-red-300"}>{s.health.label}</span>
                  {s.status === "past_due" && <p className="text-xs font-bold text-amber-300">Payment failed</p>}
                </td>
                <td className="p-2 font-mono">{s.flights30}</td>
                <td className="p-2 font-mono">{s.notes30}<span className="text-ink-3"> · {pct(s.notes30, s.flights30)}</span></td>
                <td className="p-2 font-mono">{s.cardPayments30}<span className="text-ink-3"> · {usd(s.cardCents30 / 100)}</span>{!s.paymentsOn && <p className="font-sans text-xs text-ink-3">not set up</p>}</td>
                <td className="p-2 font-mono">{s.studentsFlown30}/{s.students}</td>
                <td className="whitespace-nowrap p-2 text-ink-2">{ago(s.lastFlightAt, now)}</td>
                <td className="p-2 text-right"><HideButton kind="school" value={s.tenantKey} hidden={s.hidden} what={s.name} /></td>
              </tr>
            ))}
          </Table>
        )}
        <p className="mt-2 text-xs text-ink-3">Health (0–100) is four equal parts over 30 days: flights checked in, lesson notes on those flights, students paying online, and share of students who flew. Hover a score for the breakdown.</p>
      </section>

      {/* ---- canceled */}
      <section aria-labelledby="hq-lost">
        <h2 id="hq-lost" className="text-lg font-bold">Canceled schools</h2>
        {d.lost.length === 0 ? <Empty text="No cancellations." /> : (
          <Table head={["School", "Canceled", "Why", "Their words", ""]}>
            {d.lost.map((s) => (
              <tr key={s.tenantKey} className={`border-t border-line ${s.hidden ? "opacity-50" : ""}`}>
                <SchoolCell s={s} />
                <td className="whitespace-nowrap p-2 text-ink-2">{s.canceledAt ? ago(s.canceledAt, now) : "–"}</td>
                <td className="p-2">{s.cancelReason ? CANCEL[s.cancelReason] ?? s.cancelReason : <span className="text-ink-3">not given</span>}</td>
                <td className="p-2 text-ink-2">{s.cancelComment ?? "–"}</td>
                <td className="p-2 text-right"><HideButton kind="school" value={s.tenantKey} hidden={s.hidden} what={s.name} /></td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      {/* ---- feedback */}
      <section aria-labelledby="hq-feedback">
        <h2 id="hq-feedback" className="text-lg font-bold">Feedback from schools</h2>
        {d.feedback.length === 0 ? <Empty text="No feedback yet." /> : (
          <ul className="mt-2 space-y-2">
            {d.feedback.map((fb) => (
              <li key={fb.id} className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3 ${fb.status === "new" ? "border-emerald-500/40 bg-panel" : "border-line bg-panel opacity-70"}`}>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-ink-3"><span className="font-bold uppercase tracking-wide text-ink-2">{fb.category}</span> · {fb.school ?? "Unknown school"} · {fb.who ?? "someone"} ({fb.role}) · {ago(fb.createdAt, now)}{fb.status === "new" && <span className="ml-2 rounded bg-emerald-500/20 px-1.5 font-bold text-emerald-300">new</span>}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{fb.message}</p>
                </div>
                <form action={setFeedbackStatus.bind(null, fb.id, fb.status === "new" ? "read" : "new")}>
                  <button className="min-h-[36px] rounded-lg border border-line px-3 text-xs font-semibold text-ink-2 hover:bg-white/5">{fb.status === "new" ? "Mark read" : "Mark unread"}</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---- health */}
      <section aria-labelledby="hq-health">
        <h2 id="hq-health" className="text-lg font-bold">System health</h2>
        <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="App errors (24h)" value={String(d.health.errors24)} warn={d.health.errors24 > 0} />
          <Tile label="Failed emails (24h)" value={String(d.health.emailFailed24)} warn={d.health.emailFailed24 > 0} />
          {d.health.jobs.slice(0, 2).map((j) => <JobTile key={j.name} j={j} now={now} />)}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {d.health.jobs.slice(2).map((j) => <JobTile key={j.name} j={j} now={now} />)}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {d.health.stripe.map((s) => (
            <Tile key={s.source} label={`Stripe webhook: ${s.source}`} value={s.lastAt ? ago(s.lastAt, now) : "–"} small
              sub={s.lastAt ? `last: ${s.lastType}` : s.source === "subscriptions" ? "none yet: shows after the next signup or payment" : "none yet: shows once a school takes card payments"} />
          ))}
          <Tile label="Schools not linked to Stripe" value={String(d.health.unlinked.length)} warn={d.health.unlinked.length > 0} small
            sub={d.health.unlinked.length ? d.health.unlinked.slice(0, 2).join(", ") + (d.health.unlinked.length > 2 ? "…" : "") : "every trial and paying school is linked"} />
        </div>
        {d.health.recent.length > 0 ? (
          <Table head={["When", "What", "Where", "Message"]}>
            {d.health.recent.map((e, i) => (
              <tr key={i} className="border-t border-line align-top">
                <td className="whitespace-nowrap p-2 text-ink-2">{ago(e.at, now)}</td>
                <td className="whitespace-nowrap p-2">{e.kind === "error" ? "Error" : "Email failed"}</td>
                <td className="p-2 text-ink-2">{e.source}</td>
                <td className="break-all p-2 font-mono text-xs text-ink-2">{e.message}</td>
              </tr>
            ))}
          </Table>
        ) : <Empty text="No errors or failed emails in the last 7 days." />}
      </section>
    </main>
  );
}

function JobTile({ j, now }: { j: HqData["health"]["jobs"][number]; now: number }) {
  const late = j.lastRunAt !== null && now - Date.parse(j.lastRunAt) > 26 * 3600e3;
  return <Tile label={`Daily job: ${j.name}`} value={j.lastRunAt ? ago(j.lastRunAt, now) : "–"} sub={j.lastRunAt ? (late ? "late: should run daily" : "ran on time") : "no run recorded yet"} warn={late} small />;
}

function Tile({ label, value, sub, warn, small }: { label: string; value: string; sub?: string; warn?: boolean; small?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${warn ? "border-amber-400/40 bg-amber-400/10" : "border-line bg-panel"}`}>
      <p className="text-xs text-ink-3">{label}</p>
      <p className={`mt-0.5 font-mono font-bold ${small ? "text-lg" : "text-2xl"}`}>{value}</p>
      {sub && <p className="text-xs text-ink-3">{sub}</p>}
    </div>
  );
}

const HiddenTag = () => <span className="ml-2 rounded bg-panel-2 px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink-3">hidden</span>;

function HideButton({ kind, value, hidden, what }: { kind: "school" | "email"; value: string; hidden: boolean; what: string }) {
  return (
    <form action={setHidden.bind(null, kind, value, !hidden)}>
      <button title={hidden ? `Count ${what} again` : `Leave ${what} out of the numbers (your own or a test)`} className="min-h-[32px] rounded-lg border border-line px-2.5 text-xs font-semibold text-ink-3 hover:bg-white/5 hover:text-ink">
        {hidden ? "Unhide" : "Hide"}
      </button>
    </form>
  );
}

function SchoolCell({ s }: { s: HqSchool }) {
  return (
    <td className="p-2">
      <p className="font-semibold">{s.name}{s.hidden && <HiddenTag />}</p>
      {s.status !== "canceled" && <p className="text-xs text-ink-2">{PLANS[s.plan].name} · ${s.priceCents / 100}/mo</p>}
      {s.email ? <a href={mail(s.email, "FlightLine")} className="break-all text-xs text-emerald-400 hover:underline">{s.email}</a> : <p className="text-xs text-ink-3">no email</p>}
    </td>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="mt-2 overflow-x-auto rounded-xl border border-line bg-panel">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead><tr className="text-xs uppercase tracking-wide text-ink-3">{head.map((h, i) => <th key={i} className="p-2 font-semibold">{h}</th>)}</tr></thead>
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
      <figcaption className="flex items-baseline justify-between gap-2 text-sm"><span className="font-semibold">{title}</span><span className="font-mono text-xs text-ink-3">{total} total · max {max}</span></figcaption>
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
