// "Do today" on the founder dashboard and in the morning email. Pure: built from loadHq's data.
import type { HqData } from "./load";

export type Todo = { tone: "hot" | "warn" | "info"; text: string; detail: string; email?: string; subject?: string; cta?: string };

const DAY = 86_400_000;
export function ago(iso: string | null, now: number): string {
  if (!iso) return "never";
  const m = Math.round((now - Date.parse(iso)) / 60000);
  if (m < 60) return `${Math.max(1, m)}m ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function buildTodos(d: HqData, now: number): Todo[] {
  const t: Todo[] = [];
  const trials = d.trials.filter((s) => !s.hidden);
  const customers = d.customers.filter((s) => !s.hidden);

  // Problems with the app itself come first: they affect every school.
  if (d.health.unlinked.length > 0) {
    const n = d.health.unlinked.length;
    t.push({ tone: "warn", text: `${plural(n, "school")} never got linked to Stripe`, detail: `${d.health.unlinked.slice(0, 3).join(", ")}${n > 3 ? "…" : ""}. Stripe's signup message isn't reaching Flightline, so billing and the customer portal won't work for them. Check Stripe → Workbench → Webhooks (the subscriptions destination and its failed deliveries) and STRIPE_WEBHOOK_SECRET in Vercel.` });
  }
  for (const s of d.unfinished.filter((x) => !x.hidden && now - Date.parse(x.createdAt) < 7 * DAY && now - Date.parse(x.createdAt) > 3600e3)) {
    t.push({ tone: "hot", text: `${s.name} signed up but didn't add a card`, detail: `Started ${ago(s.createdAt, now)}. Their trial begins once they sign in and finish the card page.`, email: s.email ?? undefined, subject: "Your Flightline trial" });
  }
  if (d.health.errors24 > 0) {
    const last = d.health.recent.find((e) => e.kind === "error");
    t.push({ tone: "warn", text: `${plural(d.health.errors24, "app error")} in the last 24 hours`, detail: last ? `Latest: ${last.source} · ${last.message.slice(0, 160)}` : "See System health." });
  }
  if (d.health.emailFailed24 > 0) {
    t.push({ tone: "warn", text: `${plural(d.health.emailFailed24, "email")} failed to send in the last 24 hours`, detail: "Check Resend (plan limits, domain, API key). See System health." });
  }
  for (const j of d.health.jobs) {
    if (j.lastRunAt && now - Date.parse(j.lastRunAt) > 26 * 3600e3) {
      t.push({ tone: "warn", text: `The daily "${j.name}" job hasn't run since ${ago(j.lastRunAt, now)}`, detail: "Check Vercel → Cron Jobs and that CRON_SECRET is set." });
    }
  }

  for (const s of customers.filter((c) => c.status === "past_due")) {
    t.push({ tone: "warn", text: `${s.name}'s payment failed`, detail: "Stripe retries, but a short note helps them fix the card.", email: s.email ?? undefined, subject: "Your Flightline payment", cta: "Email" });
  }
  for (const s of trials.filter((x) => x.daysLeft !== null && x.daysLeft >= 0 && x.daysLeft <= 7)) {
    t.push({ tone: "warn", text: `${s.name}'s trial ends in ${plural(s.daysLeft!, "day")}`, detail: `${s.flights30} flights checked in · setup ${s.setupDone}/${s.setupTotal}`, email: s.email ?? undefined, subject: "Your Flightline trial", cta: "Email" });
  }
  for (const l of d.leads.filter((x) => !x.hidden && x.steps.includes("checkin") && !x.startedTrial && now - Date.parse(x.createdAt) < 7 * DAY)) {
    t.push({ tone: "hot", text: `${l.firstName} checked in a flight in the demo`, detail: `${l.email} · ${ago(l.createdAt, now)} · no trial yet${l.source ? ` · came from ${l.source}` : ""}`, email: l.email, subject: "Your Flightline demo", cta: "Email" });
  }
  for (const s of trials.filter((x) => x.setupDone < 3 && now - Date.parse(x.createdAt) > 3 * DAY)) {
    t.push({ tone: "info", text: `${s.name} is stuck on setup`, detail: `${s.setupDone}/${s.setupTotal} done · next: ${s.nextSetup ?? "-"}`, email: s.email ?? undefined, subject: "Need a hand setting up Flightline?", cta: "Offer help" });
  }
  for (const s of customers) {
    const quiet = !s.lastFlightAt || now - Date.parse(s.lastFlightAt) > 14 * DAY;
    if (quiet) t.push({ tone: "warn", text: `${s.name} hasn't checked in a flight in 2+ weeks`, detail: `Last flight ${ago(s.lastFlightAt, now)}. Quiet schools cancel.`, email: s.email ?? undefined, subject: "Checking in from Flightline", cta: "Email" });
    else if (s.health.label === "At risk") t.push({ tone: "info", text: `${s.name} is only using part of Flightline (health ${s.health.score}/100)`, detail: weakest(s.health.parts), email: s.email ?? undefined, subject: "Getting more out of Flightline", cta: "Email" });
  }
  const fresh = d.feedback.filter((f) => f.status === "new").length;
  if (fresh) t.push({ tone: "info", text: `${plural(fresh, "new feedback message")}`, detail: "See Feedback." });
  return t;
}

function weakest(p: { flying: number; notes: number; payments: number; students: number }): string {
  const tips: Record<keyof typeof p, string> = {
    flying: "Few flights checked in.",
    notes: "Instructors aren't sending lesson notes.",
    payments: "Students aren't paying online.",
    students: "Most students haven't flown this month.",
  };
  const k = (Object.keys(p) as (keyof typeof p)[]).sort((a, b) => p[a] - p[b])[0];
  return `Weakest: ${tips[k]}`;
}
