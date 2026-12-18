import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { isDemoTenant } from "@/lib/demo/tenant";
import { isGuideStep, type GuideStep } from "@/lib/demo/guide";
import { loadSetupSteps } from "@/lib/setup/checklist";
import { addDays, todayInTz } from "@/lib/dispatch/time";
import { PRICE_MONTHLY, TRIAL_DAYS } from "@/lib/saas/founding-offer";

export const HQ_TZ = "America/Chicago";
export const GOAL_YEARLY = 200_000;
const DAY = 86_400_000;

export type HqLead = { firstName: string; email: string; createdAt: string; steps: GuideStep[]; startedTrial: boolean };
export type HqSchool = {
  name: string; tenantKey: string; email: string | null; status: string; priceCents: number; createdAt: string;
  trialEndsAt: string | null; daysLeft: number | null; setupDone: number; setupTotal: number; nextSetup: string | null;
  flights30: number; lastFlightAt: string | null; students: number; instructors: number; aircraft: number; paymentsOn: boolean;
};
export type HqFeedback = { createdAt: string; school: string | null; who: string | null; role: string; category: string; message: string; status: string };
export type HqData = {
  generatedAt: string;
  revenue: { mrr: number; arr: number; paying: number; pastDue: number; trialing: number; trialPipeline: number; canceled: number; goalYearly: number; schoolsToGoal: number };
  funnel30: { demos: number; checkedIn: number; finished: number; trials: number; trialToPaidAllTime: number | null };
  allTime: { demos: number; trials: number };
  daily: { date: string; demos: number; trials: number }[];
  leads: HqLead[];
  trials: HqSchool[];
  customers: HqSchool[];
  lost: HqSchool[];
  feedback: HqFeedback[];
  warnings: string[];
};

type Org = { id: string; tenant_key: string; name: string; subscription_status: string; monthly_price_cents: number | null; contact_email: string | null; created_at: string; trial_ends_at?: string | null; stripe_charges_enabled?: boolean | null };

/** Everything on the founder dashboard. Each part fails on its own: a broken query shows a warning, not an error page. */
export async function loadHq(nowMs: number = Date.now()): Promise<HqData> {
  const svc = createServiceClient();
  const warnings: string[] = [];
  const since30 = new Date(nowMs - 30 * DAY).toISOString();
  const soft = async <T,>(label: string, p: PromiseLike<{ data: T | null; error: { message: string } | null; count?: number | null }>) => {
    try {
      const r = await p;
      if (r.error) { warnings.push(`${label}: ${r.error.message}`); return { data: null as T | null, count: 0 }; }
      return { data: r.data, count: r.count ?? 0 };
    } catch (e) { warnings.push(`${label}: ${(e as Error).message}`); return { data: null as T | null, count: 0 }; }
  };

  const [orgsR, leadsR, demosAllR, feedbackR] = await Promise.all([
    soft<Org[]>("Schools", svc.from("organizations").select("id, tenant_key, name, subscription_status, monthly_price_cents, contact_email, created_at, trial_ends_at, stripe_charges_enabled").order("created_at", { ascending: false }).limit(1000)),
    soft<{ first_name: string; email: string; created_at: string; steps: string[] | null }[]>("Demo leads", svc.from("demo_leads").select("first_name, email, created_at, steps").gte("created_at", since30).order("created_at", { ascending: false }).limit(500)),
    soft<unknown>("Demo count", svc.from("demo_leads").select("id", { count: "exact", head: true })),
    soft<{ created_at: string; school_name: string | null; user_name: string | null; user_role: string; category: string; message: string; status: string }[]>("Feedback", svc.from("feedback").select("created_at, school_name, user_name, user_role, category, message, status").order("created_at", { ascending: false }).limit(15)),
  ]);

  const orgs = (orgsR.data ?? []).filter((o) => !isDemoTenant(o.tenant_key));
  const emails = new Set(orgs.map((o) => (o.contact_email ?? "").trim().toLowerCase()).filter(Boolean));

  // ---- per-school activity (flights checked in, people, setup) — only real schools, in small batches
  const schools: HqSchool[] = [];
  for (let i = 0; i < orgs.length; i += 10) {
    schools.push(...await Promise.all(orgs.slice(i, i + 10).map((o) => schoolRow(o, nowMs, since30, warnings))));
  }

  const price = (s: HqSchool) => s.priceCents / 100;
  const paying = schools.filter((s) => s.status === "active" || s.status === "past_due");
  const trialing = schools.filter((s) => s.status === "trialing");
  const lost = schools.filter((s) => s.status === "canceled");
  const mrr = paying.reduce((n, s) => n + price(s), 0);

  // ---- demo leads (last 30 days)
  const leads: HqLead[] = (leadsR.data ?? []).map((l) => ({
    firstName: String(l.first_name), email: String(l.email), createdAt: String(l.created_at),
    steps: (l.steps ?? []).filter(isGuideStep), startedTrial: emails.has(String(l.email).trim().toLowerCase()),
  }));

  // ---- daily demos & trials, last 30 days, in the founder's timezone
  const today = todayInTz(HQ_TZ, nowMs);
  const days = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
  const tally = new Map(days.map((d) => [d, { date: d, demos: 0, trials: 0 }]));
  for (const l of leads) { const d = tally.get(todayInTz(HQ_TZ, Date.parse(l.createdAt))); if (d) d.demos++; }
  for (const s of schools) { const d = tally.get(todayInTz(HQ_TZ, Date.parse(s.createdAt))); if (d) d.trials++; }

  const decided = paying.length + lost.length + trialing.filter((s) => s.daysLeft !== null && s.daysLeft < 0).length;
  return {
    generatedAt: new Date(nowMs).toISOString(),
    revenue: {
      mrr, arr: mrr * 12, paying: paying.length, pastDue: paying.filter((s) => s.status === "past_due").length,
      trialing: trialing.length, trialPipeline: trialing.reduce((n, s) => n + price(s), 0), canceled: lost.length,
      goalYearly: GOAL_YEARLY, schoolsToGoal: Math.max(0, Math.ceil((GOAL_YEARLY / 12 - mrr) / PRICE_MONTHLY)),
    },
    funnel30: {
      demos: leads.length,
      checkedIn: leads.filter((l) => l.steps.includes("checkin")).length,
      finished: leads.filter((l) => l.steps.length === 5).length,
      trials: schools.filter((s) => Date.parse(s.createdAt) >= nowMs - 30 * DAY).length,
      trialToPaidAllTime: decided ? paying.length / decided : null,
    },
    allTime: { demos: demosAllR.count, trials: schools.length },
    daily: days.map((d) => tally.get(d)!),
    leads,
    trials: trialing.sort((a, b) => (a.daysLeft ?? 99) - (b.daysLeft ?? 99)),
    customers: paying.sort((a, b) => a.flights30 - b.flights30),
    lost,
    feedback: (feedbackR.data ?? []).map((f) => ({ createdAt: f.created_at, school: f.school_name, who: f.user_name, role: f.user_role, category: f.category, message: f.message, status: f.status })),
    warnings,
  };
}

async function schoolRow(o: Org, nowMs: number, since30: string, warnings: string[]): Promise<HqSchool> {
  const svc = createServiceClient();
  const key = o.tenant_key;
  const count = { count: "exact" as const, head: true };
  try {
    const [flights, last, students, instructors, aircraft, setup] = await Promise.all([
      svc.from("checkins").select("id", count).eq("ghl_location_id", key).gte("created_at", since30),
      svc.from("checkins").select("created_at").eq("ghl_location_id", key).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      svc.from("people").select("id", count).eq("ghl_location_id", key).eq("role", "student").eq("active", true),
      svc.from("people").select("id", count).eq("ghl_location_id", key).eq("role", "cfi").eq("active", true),
      svc.from("aircraft").select("id", count).eq("ghl_location_id", key),
      o.subscription_status === "trialing" ? loadSetupSteps(key) : Promise.resolve(null),
    ]);
    const ends = o.trial_ends_at ? Date.parse(o.trial_ends_at) : Date.parse(o.created_at) + TRIAL_DAYS * 86_400_000;
    return {
      name: o.name, tenantKey: key, email: o.contact_email, status: o.subscription_status,
      priceCents: Number(o.monthly_price_cents ?? PRICE_MONTHLY * 100), createdAt: o.created_at,
      trialEndsAt: o.subscription_status === "trialing" ? new Date(ends).toISOString() : null,
      daysLeft: o.subscription_status === "trialing" ? Math.ceil((ends - nowMs) / 86_400_000) : null,
      setupDone: setup ? setup.filter((s) => s.done).length : 0, setupTotal: setup?.length ?? 0,
      nextSetup: setup?.find((s) => !s.done)?.title ?? null,
      flights30: flights.count ?? 0, lastFlightAt: (last.data?.created_at as string | undefined) ?? null,
      students: students.count ?? 0, instructors: instructors.count ?? 0, aircraft: aircraft.count ?? 0,
      paymentsOn: !!o.stripe_charges_enabled,
    };
  } catch (e) {
    warnings.push(`${o.name}: ${(e as Error).message}`);
    return {
      name: o.name, tenantKey: key, email: o.contact_email, status: o.subscription_status, priceCents: Number(o.monthly_price_cents ?? PRICE_MONTHLY * 100),
      createdAt: o.created_at, trialEndsAt: null, daysLeft: null, setupDone: 0, setupTotal: 0, nextSetup: null,
      flights30: 0, lastFlightAt: null, students: 0, instructors: 0, aircraft: 0, paymentsOn: false,
    };
  }
}
