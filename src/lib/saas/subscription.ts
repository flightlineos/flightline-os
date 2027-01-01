import "server-only";
import { after } from "next/server";
import { env } from "@/lib/env";
import { sendWelcomeEmail } from "@/lib/email/account";
import { recordEvent } from "@/lib/founder/events";
import { stripe } from "@/lib/payments/stripe";
import { createServiceClient } from "@/lib/supabase/service";
import { accessBlock, liveStatus, pickLiveSubscription, trialTerms, type AccessBlock, type StripeSub } from "./access";
import { planKey, type PlanKey, TRIAL_DAYS } from "./plans";
import { stripePriceFor } from "./plan";
import { updateOrganizationSubscription } from "./store";

/** The school's own Flightline subscription: checkout, and keeping our record in step with Stripe. */
export type BillingOrg = { id: string; tenantKey: string; name: string; homeIcao: string; plan: PlanKey; status: string; stripeCustomerId: string | null; trialEndsAt: string | null; block: AccessBlock | null };

export async function loadBillingOrg(by: { id: string } | { tenantKey: string }): Promise<BillingOrg | null> {
  const q = createServiceClient().from("organizations").select("id, tenant_key, name, home_icao, plan_tier, subscription_status, stripe_customer_id, trial_ends_at");
  const { data, error } = await ("id" in by ? q.eq("id", by.id) : q.eq("tenant_key", by.tenantKey)).maybeSingle();
  if (error) throw new Error(`could not load school billing: ${error.message}`);
  if (!data) return null;
  const org = {
    id: String(data.id), tenantKey: String(data.tenant_key), name: String(data.name), homeIcao: String(data.home_icao ?? ""),
    plan: planKey(data.plan_tier as string | null), status: String(data.subscription_status),
    stripeCustomerId: (data.stripe_customer_id as string | null) ?? null, trialEndsAt: (data.trial_ends_at as string | null) ?? null,
  };
  return { ...org, block: accessBlock(org, !!process.env.STRIPE_SECRET_KEY) };
}

export function tierForPrice(priceId: string | undefined): PlanKey | undefined {
  if (!priceId) return undefined;
  if (priceId === stripePriceFor("starter")) return "starter";
  if (priceId === stripePriceFor("pro")) return "pro";
  return undefined;
}

/** outage: Stripe is down or unreachable (worth retrying), as opposed to refusing the request. */
type Lookup = { ok: true; sub: StripeSub | null } | { ok: false; message: string; outage: boolean };
const failed = (r: { status: number; message: string }) => ({ ok: false as const, message: r.message, outage: r.status === 0 || r.status === 429 || r.status >= 500 });

/** What Stripe says right now, across the given customers. */
export async function lookUpSubscription(orgId: string, customers: (string | null | undefined)[]): Promise<Lookup> {
  const ids = [...new Set(customers.filter((c): c is string => !!c && c.startsWith("cus_")))];
  const lists = await Promise.all(ids.map((customer) => stripe<{ data: StripeSub[] }>("GET", "subscriptions", { customer, status: "all", limit: 100 })));
  const subs: StripeSub[] = [];
  for (const l of lists) { if (!l.ok) return failed(l); subs.push(...l.data.data); }
  return { ok: true, sub: pickLiveSubscription(subs, orgId) };
}

/** For a school with no saved customer: find a checkout it completed that we never heard about. */
async function findMissedCheckout(org: BillingOrg, email: string | undefined): Promise<Lookup> {
  if (org.stripeCustomerId) return lookUpSubscription(org.id, [org.stripeCustomerId]);
  if (!email) return { ok: true, sub: null };
  const c = await stripe<{ data: { id: string }[] }>("GET", "customers", { email, limit: 20 });
  return c.ok ? lookUpSubscription(org.id, c.data.data.map((x) => x.id)) : failed(c);
}

/** Saves a live subscription to the school's record. Safe to repeat. The first one also sends the welcome email. */
export async function applySubscription(orgId: string, sub: StripeSub): Promise<void> {
  const status = liveStatus(sub.status);
  if (!status) return;
  const svc = createServiceClient();
  const must = (error: { message: string } | null, what: string) => { if (error) throw new Error(`could not save ${what}: ${error.message}`); };

  if (typeof sub.trial_end === "number") {
    // A changed trial end resets the "trial ends in a week" email.
    const ends = new Date(sub.trial_end * 1000).toISOString();
    const { data: cur, error } = await svc.from("organizations").select("trial_ends_at").eq("id", orgId).maybeSingle();
    must(error, "trial end");
    if (cur && (!cur.trial_ends_at || Date.parse(String(cur.trial_ends_at)) !== Date.parse(ends))) {
      must((await svc.from("organizations").update({ trial_ends_at: ends, trial_reminder_sent_at: null }).eq("id", orgId)).error, "trial end");
    }
  }
  if (!sub.cancel_at_period_end) {
    must((await svc.from("organizations").update({ canceled_at: null, cancel_reason: null, cancel_comment: null }).eq("id", orgId).not("canceled_at", "is", null)).error, "cancellation");
  }
  await updateOrganizationSubscription(orgId, { planTier: tierForPrice(sub.items?.data?.[0]?.price?.id), subscriptionStatus: status });

  // Linking the customer is what opens the school, so it goes last. Only one caller can win the first link.
  const first = await svc.from("organizations").update({ stripe_customer_id: sub.customer }).eq("id", orgId).is("stripe_customer_id", null).select("id");
  must(first.error, "customer id");
  if (first.data?.length) {
    try { after(() => welcomeOwner(orgId)); } catch { await welcomeOwner(orgId); }
  } else {
    must((await svc.from("organizations").update({ stripe_customer_id: sub.customer }).eq("id", orgId).neq("stripe_customer_id", sub.customer)).error, "customer id");
  }
}

async function welcomeOwner(orgId: string): Promise<void> {
  try {
    const { data } = await createServiceClient().from("organization_members")
      .select("profiles(full_name, email, username), organizations(name)").eq("organization_id", orgId).eq("role", "admin").eq("status", "active")
      .order("created_at", { ascending: true }).limit(1).maybeSingle();
    const one = <T,>(v: unknown): T | null => (Array.isArray(v) ? v[0] ?? null : v) as T | null;
    const p = one<{ full_name: string | null; email: string | null; username: string | null }>(data?.profiles);
    const o = one<{ name: string }>(data?.organizations);
    if (p?.email && o) await sendWelcomeEmail({ to: p.email, name: p.full_name || "there", schoolName: o.name, username: p.username ?? "", role: "admin", isOwner: true });
  } catch (e) { console.error("[billing] welcome email failed", e); }
}

/** Opens the school if Stripe already has a live subscription for it. "unknown" = couldn't ask Stripe. */
export async function syncIfPaid(org: BillingOrg, email: string | undefined): Promise<"open" | "none" | "unknown"> {
  const found = await findMissedCheckout(org, email);
  if (!found.ok) {
    await recordEvent("error", "subscription check", `${org.tenantKey}: ${found.message}`);
    return "unknown";
  }
  if (!found.sub) return "none";
  await applySubscription(org.id, found.sub);
  return "open";
}

export type CheckoutStart = { ok: true; url: string } | { ok: false; message: string };
const SORRY = "We couldn't open the payment page just now. Try again in a minute, or email support@flightlineos.com.";

/** A Stripe checkout page for a school that hasn't finished signing up, or is coming back after canceling. */
export async function createCheckout(org: BillingOrg, block: AccessBlock, email: string | undefined, opts: { isNew?: boolean } = {}): Promise<CheckoutStart> {
  const price = stripePriceFor(org.plan);
  if (!price) {
    await recordEvent("error", "trial signup", `No Stripe price configured for plan ${org.plan}`);
    return { ok: false, message: SORRY };
  }
  if (!opts.isNew) await expireOpenCheckouts(org, email);
  const terms = trialTerms(block, org.trialEndsAt, Date.now());
  const base = env().APP_URL.replace(/\/+$/, "");
  const metadata = { organizationId: org.id, planTier: org.plan };
  const r = await stripe<{ url?: string }>("POST", "checkout/sessions", {
    mode: "subscription",
    success_url: `${base}/api/billing/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/activate?canceled=1`,
    ...(org.stripeCustomerId ? { customer: org.stripeCustomerId } : { customer_email: email }),
    line_items: [{ price, quantity: 1 }],
    subscription_data: {
      metadata,
      ...(terms.kind === "full" ? { trial_period_days: TRIAL_DAYS } : terms.kind === "remaining" ? { trial_end: Math.floor(terms.endsAtMs / 1000) } : {}),
    },
    metadata,
  });
  if (r.ok && r.data.url) return { ok: true, url: r.data.url };
  await recordEvent("error", "trial signup", `Checkout failed for ${org.tenantKey}: ${r.ok ? "no url" : r.message}`);
  return { ok: false, message: SORRY };
}

/** Closes this school's older checkout pages, so a forgotten tab can't start a second subscription. */
async function expireOpenCheckouts(org: BillingOrg, email: string | undefined): Promise<void> {
  const by = org.stripeCustomerId ? { customer: org.stripeCustomerId } : email ? { customer_details: { email } } : null;
  if (!by) return;
  const open = await stripe<{ data: { id: string; metadata?: Record<string, string> | null }[] }>("GET", "checkout/sessions", { ...by, status: "open", limit: 20 });
  if (!open.ok) { console.warn("[billing] could not list open checkouts", open.message); return; }
  await Promise.all(open.data.data.filter((s) => s.metadata?.organizationId === org.id).map((s) => stripe("POST", `checkout/sessions/${encodeURIComponent(s.id)}/expire`)));
}
