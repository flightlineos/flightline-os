import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { isDemoTenant } from "@/lib/demo/tenant";
import { isGuideStep, type GuideStep } from "@/lib/demo/guide";
import { loadSetupSteps } from "@/lib/setup/checklist";
import { addDays, todayInTz } from "@/lib/dispatch/time";
import { PRICE_PRO, TRIAL_DAYS, planKey, type PlanKey } from "@/lib/saas/plans";
import { accessBlock } from "@/lib/saas/access";
import { schoolHealth, type Health } from "./health";

export const HQ_TZ = "America/Chicago";
export const GOAL_YEARLY = 200_000;
/** The scheduled jobs that should run every day (see vercel.json). */
export const DAILY_JOBS = ["outbox", "reminders", "demo-cleanup", "digest"] as const;
const DAY = 86_400_000;

export type HqLead = { firstName: string; email: string; createdAt: string; steps: GuideStep[]; startedTrial: boolean; source: string | null; hidden: boolean };
export type HqSchool = {
  name: string; tenantKey: string; email: string | null; status: string; priceCents: number; createdAt: string;
  plan: PlanKey; stripeLinked: boolean;
  trialEndsAt: string | null; daysLeft: number | null; setupDone: number; setupTotal: number; nextSetup: string | null;
  flights30: number; lastFlightAt: string | null; students: number; instructors: number; aircraft: number; paymentsOn: boolean;
  notes30: number; cardPayments30: number; cardCents30: number; studentsFlown30: number; health: Health;
  source: string | null; canceledAt: string | null; cancelReason: string | null; cancelComment: string | null; hidden: boolean;
};
export type HqFeedback = { id: string; createdAt: string; school: string | null; who: string | null; role: string; category: string; message: string; status: string };
export type HqSourceRow = { source: string; visitors: number; demos: number; trials: number; paying: number };
export type HqHealth = {
  errors24: number; emailFailed24: number;
  recent: { at: string; kind: string; source: string; message: string }[];
  jobs: { name: string; lastRunAt: string | null; summary: string | null }[];
  tracking: boolean;
  /** Last signed delivery from each Stripe webhook (null = none recorded yet). */
  stripe: { source: "subscriptions" | "student payments"; lastAt: string | null; lastType: string | null }[];
  /** Counted paying schools that never got a Stripe customer: the subscription webhook isn't reaching us. */
  unlinked: string[];
};
export type HqData = {
  generatedAt: string;
  revenue: { mrr: number; arr: number; paying: number; pastDue: number; trialing: number; trialPipeline: number; canceled: number; goalYearly: number; schoolsToGoal: number; cardCents30: number; pro: number; base: number; movedUp30: number };
  funnel30: { visitors: number; demos: number; checkedIn: number; finished: number; trials: number; trialToPaidAllTime: number | null };
  allTime: { demos: number; trials: number };
  daily: { date: string; visitors: number; demos: number; trials: number }[];
  sources: HqSourceRow[];
  leads: HqLead[];
  trials: HqSchool[];
  /** Signed up but never finished the card page. They can't use Flightline until they do. */
  unfinished: HqSchool[];
  customers: HqSchool[];
  lost: HqSchool[];
  feedback: HqFeedback[];
  health: HqHealth;
  hiddenCount: number;
  warnings: string[];
};

type Org = {
  id: string; tenant_key: string; name: string; subscription_status: string; monthly_price_cents: number | null; contact_email: string | null; created_at: string;
  trial_ends_at?: string | null; stripe_charges_enabled?: boolean | null; plan_tier?: string | null; stripe_customer_id?: string | null; source?: string | null; canceled_at?: string | null; cancel_reason?: string | null; cancel_comment?: string | null;
};
type Res<T> = PromiseLike<{ data: T | null; error: { message: string } | null; count?: number | null }>;

/**
 * Everything on the founder dashboard. Each part fails on its own: a broken query shows a warning, not an error page.
 * Hidden schools and emails (the founder's own, tests) are left out of every number unless showHidden.
 */
export async function loadHq(opts: { nowMs?: number; showHidden?: boolean } = {}): Promise<HqData> {
  const nowMs = opts.nowMs ?? Date.now();
  const svc = createServiceClient();
  const warnings: string[] = [];
  const since30 = new Date(nowMs - 30 * DAY).toISOString();
  const today = todayInTz(HQ_TZ, nowMs);
  const days = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
  const soft = async <T,>(label: string, p: Res<T>) => {
    try {
      const r = await p;
      if (r.error) { warnings.push(`${label}: ${r.error.message}`); return { data: null as T | null, count: 0 }; }
      return { data: r.data, count: r.count ?? 0 };
    } catch (e) { warnings.push(`${label}: ${(e as Error).message}`); return { data: null as T | null, count: 0 }; }
  };

  const lastStripe = (source: string) => svc.from("system_events").select("at, message").eq("kind", "stripe").eq("source", source).order("at", { ascending: false }).limit(1);
  const [hiddenR, orgsR, leadsR, leadsAllR, feedbackR, visitsR, eventsR, subsR, payR, plansR] = await Promise.all([
    soft<{ kind: string; value: string }[]>("Hidden list", svc.from("hq_hidden").select("kind, value")),
    soft<Org[]>("Schools", svc.from("organizations").select("id, tenant_key, name, subscription_status, monthly_price_cents, contact_email, created_at, trial_ends_at, stripe_charges_enabled, plan_tier, stripe_customer_id, source, canceled_at, cancel_reason, cancel_comment").order("created_at", { ascending: false }).limit(1000)),
    soft<{ first_name: string; email: string; created_at: string; steps: string[] | null; source: string | null }[]>("Demo leads", svc.from("demo_leads").select("first_name, email, created_at, steps, source").gte("created_at", since30).order("created_at", { ascending: false }).limit(1000)),
    soft<{ email: string }[]>("Demo count", svc.from("demo_leads").select("email").limit(20000)),
    soft<{ id: string; created_at: string; school_name: string | null; user_name: string | null; user_role: string; category: string; message: string; status: string }[]>("Feedback", svc.from("feedback").select("id, created_at, school_name, user_name, user_role, category, message, status").order("created_at", { ascending: false }).limit(20)),
    soft<{ day: string; path: string; source: string; visits: number }[]>("Visits", svc.from("site_visits").select("day, path, source, visits").gte("day", days[0]).limit(20000)),
    soft<{ at: string; kind: string; source: string; message: string }[]>("Health", svc.from("system_events").select("at, kind, source, message").gte("at", new Date(nowMs - 7 * DAY).toISOString()).order("at", { ascending: false }).limit(2000)),
    soft<{ at: string; message: string }[]>("Stripe check", lastStripe("subscriptions")),
    soft<{ at: string; message: string }[]>("Stripe check", lastStripe("student payments")),
    soft<{ at: string; source: string; message: string }[]>("Plan changes", svc.from("system_events").select("at, source, message").eq("kind", "plan").gte("at", since30).limit(1000)),
  ]);

  const hiddenSchools = new Set((hiddenR.data ?? []).filter((h) => h.kind === "school").map((h) => h.value));
  const hiddenEmails = new Set((hiddenR.data ?? []).filter((h) => h.kind === "email").map((h) => h.value.toLowerCase()));
  const lc = (e: string | null | undefined) => (e ?? "").trim().toLowerCase();
  const show = opts.showHidden === true;

  const allOrgs = (orgsR.data ?? []).filter((o) => !isDemoTenant(o.tenant_key));
  const orgHidden = (o: Org) => hiddenSchools.has(o.tenant_key);
  const orgs = allOrgs.filter((o) => show || !orgHidden(o));
  const emails = new Set(allOrgs.map((o) => lc(o.contact_email)).filter(Boolean));

  // ---- per-school activity, in small batches
  const schools: HqSchool[] = [];
  for (let i = 0; i < orgs.length; i += 8) {
    schools.push(...await Promise.all(orgs.slice(i, i + 8).map((o) => schoolRow(o, nowMs, since30, orgHidden(o), warnings))));
  }
  const isUnfinished = (s: HqSchool) => accessBlock({ tenantKey: s.tenantKey, status: s.status, stripeCustomerId: s.stripeLinked ? "linked" : null }, !!process.env.STRIPE_SECRET_KEY) === "unfinished";
  const counted = schools.filter((s) => !s.hidden && !isUnfinished(s));

  const price = (s: HqSchool) => s.priceCents / 100;
  const paying = counted.filter((s) => s.status === "active" || s.status === "past_due");
  const trialing = counted.filter((s) => s.status === "trialing");
  const lost = counted.filter((s) => s.status === "canceled");
  const mrr = paying.reduce((n, s) => n + price(s), 0);
  const live = [...paying, ...trialing];
  const countedKeys = new Set(counted.map((s) => s.tenantKey));
  const movedUp30 = new Set((plansR.data ?? []).filter((e) => e.message.endsWith("-> pro") && countedKeys.has(e.source)).map((e) => e.source)).size;

  // ---- demo leads (last 30 days)
  const leadsAll: HqLead[] = (leadsR.data ?? []).map((l) => ({
    firstName: String(l.first_name), email: String(l.email), createdAt: String(l.created_at),
    steps: (l.steps ?? []).filter(isGuideStep), startedTrial: emails.has(lc(l.email)), source: l.source ?? null,
    hidden: hiddenEmails.has(lc(l.email)),
  }));
  const leads = leadsAll.filter((l) => show || !l.hidden);
  const countedLeads = leadsAll.filter((l) => !l.hidden);

  // ---- visits & daily tallies (Central time days)
  const visits = visitsR.data ?? [];
  const tally = new Map(days.map((d) => [d, { date: d, visitors: 0, demos: 0, trials: 0 }]));
  for (const v of visits) { const d = tally.get(String(v.day)); if (d) d.visitors += Number(v.visits); }
  for (const l of countedLeads) { const d = tally.get(todayInTz(HQ_TZ, Date.parse(l.createdAt))); if (d) d.demos++; }
  for (const s of counted) { const d = tally.get(todayInTz(HQ_TZ, Date.parse(s.createdAt))); if (d) d.trials++; }

  // ---- sources
  const src = new Map<string, HqSourceRow>();
  const row = (k: string | null) => { const key = k ?? "unknown"; if (!src.has(key)) src.set(key, { source: key, visitors: 0, demos: 0, trials: 0, paying: 0 }); return src.get(key)!; };
  for (const v of visits) row(String(v.source)).visitors += Number(v.visits);
  for (const l of countedLeads) row(l.source).demos++;
  for (const s of counted) { if (Date.parse(s.createdAt) >= nowMs - 30 * DAY) row(s.source).trials++; if (s.status === "active" || s.status === "past_due") row(s.source).paying++; }
  const sources = [...src.values()].sort((a, b) => b.visitors - a.visitors || b.demos - a.demos || b.trials - a.trials);

  // ---- health
  const ev = eventsR.data ?? [];
  const day1 = nowMs - DAY;
  const health: HqHealth = {
    errors24: ev.filter((e) => e.kind === "error" && Date.parse(e.at) >= day1).length,
    emailFailed24: ev.filter((e) => e.kind === "email_failed" && Date.parse(e.at) >= day1).length,
    recent: ev.filter((e) => e.kind === "error" || e.kind === "email_failed").slice(0, 8),
    jobs: DAILY_JOBS.map((name) => { const last = ev.find((e) => e.kind === "cron" && e.source === name); return { name, lastRunAt: last?.at ?? null, summary: last?.message ?? null }; }),
    tracking: eventsR.data !== null,
    stripe: ([["subscriptions", subsR], ["student payments", payR]] as const).map(([source, r]) => ({ source, lastAt: r.data?.[0]?.at ?? null, lastType: r.data?.[0]?.message ?? null })),
    // A school gets its Stripe customer from the checkout webhook within seconds; allow 30 minutes for slow checkouts.
    unlinked: process.env.STRIPE_SECRET_KEY ? live.filter((s) => !s.stripeLinked && Date.parse(s.createdAt) < nowMs - 30 * 60_000).map((s) => s.name) : [],
  };

  const decided = paying.length + lost.length + trialing.filter((s) => s.daysLeft !== null && s.daysLeft < 0).length;
  return {
    generatedAt: new Date(nowMs).toISOString(),
    revenue: {
      mrr, arr: mrr * 12, paying: paying.length, pastDue: paying.filter((s) => s.status === "past_due").length,
      trialing: trialing.length, trialPipeline: trialing.reduce((n, s) => n + price(s), 0), canceled: lost.length,
      goalYearly: GOAL_YEARLY, schoolsToGoal: Math.max(0, Math.ceil((GOAL_YEARLY / 12 - mrr) / PRICE_PRO)),
      cardCents30: counted.reduce((n, s) => n + s.cardCents30, 0),
      pro: live.filter((s) => s.plan === "pro").length, base: live.filter((s) => s.plan === "starter").length, movedUp30,
    },
    funnel30: {
      visitors: visits.reduce((n, v) => n + Number(v.visits), 0),
      demos: countedLeads.length,
      checkedIn: countedLeads.filter((l) => l.steps.includes("checkin")).length,
      finished: countedLeads.filter((l) => l.steps.length === 5).length,
      trials: counted.filter((s) => Date.parse(s.createdAt) >= nowMs - 30 * DAY).length,
      trialToPaidAllTime: decided ? paying.length / decided : null,
    },
    allTime: { demos: (leadsAllR.data ?? []).filter((l) => !hiddenEmails.has(lc(l.email))).length, trials: counted.length },
    daily: days.map((d) => tally.get(d)!),
    sources,
    leads,
    unfinished: schools.filter(isUnfinished),
    trials: schools.filter((s) => s.status === "trialing" && !isUnfinished(s)).sort((a, b) => (a.daysLeft ?? 99) - (b.daysLeft ?? 99)),
    customers: schools.filter((s) => s.status === "active" || s.status === "past_due").sort((a, b) => a.health.score - b.health.score),
    lost: schools.filter((s) => s.status === "canceled"),
    feedback: (feedbackR.data ?? []).map((f) => ({ id: String(f.id), createdAt: f.created_at, school: f.school_name, who: f.user_name, role: f.user_role, category: f.category, message: f.message, status: f.status })),
    health,
    hiddenCount: allOrgs.filter(orgHidden).length + leadsAll.filter((l) => l.hidden).length,
    warnings,
  };
}

async function schoolRow(o: Org, nowMs: number, since30: string, hidden: boolean, warnings: string[]): Promise<HqSchool> {
  const svc = createServiceClient();
  const key = o.tenant_key;
  const count = { count: "exact" as const, head: true };
  const base = {
    name: o.name, tenantKey: key, email: o.contact_email, status: o.subscription_status,
    priceCents: Number(o.monthly_price_cents ?? PRICE_PRO * 100), createdAt: o.created_at,
    source: o.source ?? null, canceledAt: o.canceled_at ?? null, cancelReason: o.cancel_reason ?? null, cancelComment: o.cancel_comment ?? null,
    paymentsOn: !!o.stripe_charges_enabled, hidden, plan: planKey(o.plan_tier ?? null), stripeLinked: !!o.stripe_customer_id,
  };
  try {
    const [flights, last, students, instructors, aircraft, notes, cards, flown, setup] = await Promise.all([
      svc.from("checkins").select("id", count).eq("ghl_location_id", key).gte("created_at", since30),
      svc.from("checkins").select("created_at").eq("ghl_location_id", key).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      svc.from("people").select("id", count).eq("ghl_location_id", key).eq("role", "student").eq("active", true),
      svc.from("people").select("id", count).eq("ghl_location_id", key).eq("role", "cfi").eq("active", true),
      svc.from("aircraft").select("id", count).eq("ghl_location_id", key).is("retired_at", null),
      svc.from("lesson_debriefs").select("id", count).eq("ghl_location_id", key).gte("created_at", since30),
      svc.from("ledger_entries").select("amount_cents").eq("ghl_location_id", key).eq("kind", "payment").eq("method", "card").gte("created_at", since30).limit(5000),
      svc.from("reservations").select("student_id").eq("ghl_location_id", key).eq("status", "checked_in").gte("end_time", since30).limit(5000),
      o.subscription_status === "trialing" ? loadSetupSteps(key) : Promise.resolve(null),
    ]);
    for (const [label, r] of [["flights", flights], ["notes", notes], ["card payments", cards], ["students flown", flown]] as const) {
      if (r.error) warnings.push(`${o.name} ${label}: ${r.error.message}`);
    }
    const ends = o.trial_ends_at ? Date.parse(o.trial_ends_at) : Date.parse(o.created_at) + TRIAL_DAYS * DAY;
    const cardRows = (cards.data ?? []) as { amount_cents: number }[];
    const h = {
      checkins30: flights.count ?? 0, notes30: notes.count ?? 0, cardPayments30: cardRows.length,
      studentsFlown30: new Set(((flown.data ?? []) as { student_id: string | null }[]).map((r) => r.student_id).filter(Boolean)).size,
      students: students.count ?? 0,
    };
    return {
      ...base,
      trialEndsAt: o.subscription_status === "trialing" ? new Date(ends).toISOString() : null,
      daysLeft: o.subscription_status === "trialing" ? Math.ceil((ends - nowMs) / DAY) : null,
      setupDone: setup ? setup.filter((s) => s.done).length : 0, setupTotal: setup?.length ?? 0,
      nextSetup: setup?.find((s) => !s.done)?.title ?? null,
      flights30: h.checkins30, lastFlightAt: (last.data?.created_at as string | undefined) ?? null,
      students: h.students, instructors: instructors.count ?? 0, aircraft: aircraft.count ?? 0,
      notes30: h.notes30, cardPayments30: h.cardPayments30, cardCents30: cardRows.reduce((n, r) => n + Math.abs(Number(r.amount_cents)), 0),
      studentsFlown30: h.studentsFlown30, health: schoolHealth(h),
    };
  } catch (e) {
    warnings.push(`${o.name}: ${(e as Error).message}`);
    return {
      ...base, trialEndsAt: null, daysLeft: null, setupDone: 0, setupTotal: 0, nextSetup: null,
      flights30: 0, lastFlightAt: null, students: 0, instructors: 0, aircraft: 0,
      notes30: 0, cardPayments30: 0, cardCents30: 0, studentsFlown30: 0,
      health: schoolHealth({ checkins30: 0, notes30: 0, cardPayments30: 0, studentsFlown30: 0, students: 0 }),
    };
  }
}
