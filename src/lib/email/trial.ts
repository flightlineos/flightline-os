import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { planFor } from "@/lib/saas/plans";
import { renderEmail } from "./layout";
import { sendEmail } from "./send";
import { appUrl } from "./account";

/** The reminder for a school whose trial ends at trialEndsMs. */
export function trialReminderEmail(p: { schoolName: string; trialEndsMs: number; timezone: string; planTier?: string | null }) {
  const date = new Intl.DateTimeFormat("en-US", { timeZone: p.timezone, weekday: "long", month: "long", day: "numeric" }).format(p.trialEndsMs);
  const plan = planFor(p.planTier);
  const price = `$${plan.priceMonthly}/month`;
  const subject = `Your FlightLine trial ends ${date}`;
  const { html, text } = renderEmail({
    preheader: `Then ${price}. Cancel anytime before then if it's not for you.`,
    heading: "Your free trial ends in a week",
    intro: `${p.schoolName}'s free trial of FlightLine ends on ${date}. If you keep it, the card you added will be charged ${price} starting that day. Nothing else changes.`,
    rows: [["Trial ends", date], ["Then", `${price} (${plan.name})`], ["To cancel", "Billing → FlightLine subscription, or reply to this email"]],
    cta: { label: "Open Billing", url: appUrl("/billing") },
    outro: "Not for you? Cancel before then and you won't be charged. Questions? Just reply.",
    footer: "FlightLine",
  });
  return { subject, html, text };
}

/**
 * Daily: emails each trialing school's owner about a week before the trial ends. Claims each school first
 * (trial_reminder_sent_at) so overlapping runs never double-send. Window 5-8 days out, so a daily run
 * reaches every trial once even if a run is missed.
 */
export async function sendTrialEndingReminders(nowMs = Date.now()): Promise<{ schools: number; emails: number }> {
  const svc = createServiceClient();
  const { data, error } = await svc.from("organizations")
    .update({ trial_reminder_sent_at: new Date(nowMs).toISOString() })
    .eq("subscription_status", "trialing").is("trial_reminder_sent_at", null)
    .gte("trial_ends_at", new Date(nowMs + 5 * 86_400_000).toISOString())
    .lt("trial_ends_at", new Date(nowMs + 8 * 86_400_000).toISOString())
    .not("tenant_key", "like", "demo_%")
    .select("name, contact_email, trial_ends_at, tenant_key, plan_tier");
  if (error) { console.error("[trial] reminder claim failed", error.message); return { schools: 0, emails: 0 }; }
  let emails = 0;
  for (const o of data ?? []) {
    if (!o.contact_email || !o.trial_ends_at) continue;
    const { data: loc } = await svc.from("locations").select("timezone").eq("ghl_location_id", o.tenant_key).maybeSingle();
    const m = trialReminderEmail({ schoolName: String(o.name), trialEndsMs: Date.parse(String(o.trial_ends_at)), timezone: String(loc?.timezone ?? "America/Chicago"), planTier: o.plan_tier as string | null });
    const r = await sendEmail({ to: String(o.contact_email), subject: m.subject, html: m.html, text: m.text, replyTo: "support@flightlineos.com" });
    if (r.ok) emails++;
    else console.error("[trial] reminder not sent", o.tenant_key);
  }
  return { schools: data?.length ?? 0, emails };
}
