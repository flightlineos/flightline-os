import "server-only";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/service";
import { sendPaymentReceivedEmail } from "@/lib/email/payments";
import { stripe, stripeConfigured } from "./stripe";
import { recordAutopaySetup } from "./autopay";

export type PaymentsStatus = {
  configured: boolean; // the platform has a Stripe key at all
  accountId: string | null;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
};

type OrgRow = { id: string; name: string; tenant_key: string; contact_email: string | null; stripe_account_id: string | null; stripe_charges_enabled: boolean | null; stripe_details_submitted: boolean | null };
type StripeAccount = { id: string; charges_enabled: boolean; details_submitted: boolean };

const appUrl = (p: string) => `${env().APP_URL.replace(/\/+$/, "")}${p}`;

async function orgForTenant(tenantKey: string): Promise<OrgRow | null> {
  const { data, error } = await createServiceClient().from("organizations").select("*").eq("tenant_key", tenantKey).maybeSingle();
  if (error) return null; // includes "column does not exist" before the migration
  return data as OrgRow | null;
}

export async function getPaymentsStatus(tenantKey: string): Promise<PaymentsStatus> {
  const org = await orgForTenant(tenantKey);
  return {
    configured: stripeConfigured(),
    accountId: org?.stripe_account_id ?? null,
    chargesEnabled: !!org?.stripe_charges_enabled,
    detailsSubmitted: !!org?.stripe_details_submitted,
  };
}

async function saveAccountState(a: StripeAccount): Promise<void> {
  await createServiceClient().from("organizations")
    .update({ stripe_charges_enabled: a.charges_enabled, stripe_details_submitted: a.details_submitted })
    .eq("stripe_account_id", a.id);
}

/** Re-reads the school's account from Stripe (after onboarding, or from account.updated webhooks). */
export async function syncAccount(accountId: string): Promise<StripeAccount | null> {
  const r = await stripe<StripeAccount>("GET", `accounts/${encodeURIComponent(accountId)}`);
  if (!r.ok) {
    console.error("[payments] account sync failed", r.message);
    return null;
  }
  await saveAccountState(r.data);
  return r.data;
}

/** Creates the school's Stripe account if needed and returns a Stripe-hosted onboarding link. */
export async function startOnboarding(tenantKey: string): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  if (!stripeConfigured()) return { ok: false, message: "Online payments aren't available yet." };
  const org = await orgForTenant(tenantKey);
  if (!org) return { ok: false, message: "School not found." };
  let accountId = org.stripe_account_id;
  if (!accountId) {
    const created = await stripe<StripeAccount>("POST", "accounts", {
      type: "standard",
      email: org.contact_email ?? undefined,
      business_profile: { name: org.name },
      metadata: { organizationId: org.id, tenantKey },
    }, { idempotencyKey: `fl-connect-${org.id}` });
    if (!created.ok) return { ok: false, message: created.message };
    accountId = created.data.id;
    const { error } = await createServiceClient().from("organizations").update({ stripe_account_id: accountId }).eq("id", org.id).is("stripe_account_id", null);
    if (error) return { ok: false, message: "Couldn't save the Stripe account. Try again." };
  }
  const link = await stripe<{ url: string }>("POST", "account_links", {
    account: accountId,
    type: "account_onboarding",
    refresh_url: appUrl("/billing?stripe=refresh"),
    return_url: appUrl("/billing?stripe=return"),
  });
  return link.ok ? { ok: true, url: link.data.url } : { ok: false, message: link.message };
}

export const MIN_PAYMENT_CENTS = 500;
export const MAX_PAYMENT_CENTS = 2_000_000;

/** Stripe Checkout on the school's account for a student paying (or prepaying) their balance. */
export async function createBalanceCheckout(p: { tenantKey: string; studentId: string; studentEmail: string | null; amountCents: number; returnPath?: string }): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const org = await orgForTenant(p.tenantKey);
  if (!org?.stripe_account_id || !org.stripe_charges_enabled) return { ok: false, message: "Your school isn't set up for online payments yet." };
  const meta = { fl_tenant: p.tenantKey, fl_student: p.studentId, fl_kind: "balance" };
  const r = await stripe<{ id: string; url: string }>("POST", "checkout/sessions", {
    mode: "payment",
    // A parent paying from their link comes back to that page (they have no FlightLine sign-in).
    success_url: appUrl(p.returnPath ? `${p.returnPath}?session_id={CHECKOUT_SESSION_ID}` : "/pay/done?session_id={CHECKOUT_SESSION_ID}"),
    cancel_url: appUrl(p.returnPath ? `${p.returnPath}?pay=canceled` : "/?pay=canceled#account"),
    customer_email: p.studentEmail ?? undefined,
    submit_type: "pay",
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: p.amountCents, product_data: { name: `${org.name} · flight account payment` } } }],
    metadata: meta,
    payment_intent_data: { metadata: meta, description: `${org.name} account payment` },
  }, { account: org.stripe_account_id });
  return r.ok ? { ok: true, url: r.data.url } : { ok: false, message: r.message };
}

type CheckoutSession = {
  id: string; payment_status: string; amount_total: number | null; currency: string | null;
  payment_intent: string | { id: string } | null; metadata: Record<string, string> | null;
  mode?: string; status?: string | null; customer?: string | null; setup_intent?: string | { id: string } | null;
};

export type RecordResult = { recorded: boolean; amountCents: number; studentId: string | null; reason?: string };

/**
 * Turns a paid Checkout Session into a ledger payment. Safe to call many times (webhook and the
 * return page both call it): the payment intent id is a unique external_ref.
 * accountId must be the account the session was retrieved from / the webhook came from.
 */
export async function recordCheckoutPayment(accountId: string, s: CheckoutSession): Promise<RecordResult> {
  const studentId = s.metadata?.fl_student ?? null;
  const tenantKey = s.metadata?.fl_tenant ?? null;
  const amount = s.amount_total ?? 0;
  if (s.payment_status !== "paid") return { recorded: false, amountCents: amount, studentId, reason: "not_paid" };
  if (!studentId || !tenantKey || s.metadata?.fl_kind !== "balance") return { recorded: false, amountCents: amount, studentId, reason: "not_ours" };
  if ((s.currency ?? "usd") !== "usd" || amount <= 0) return { recorded: false, amountCents: amount, studentId, reason: "bad_amount" };
  // The money landed in accountId; only credit a student of the school that owns that account.
  const org = await orgForTenant(tenantKey);
  if (!org || org.stripe_account_id !== accountId) return { recorded: false, amountCents: amount, studentId, reason: "account_mismatch" };
  const svc = createServiceClient();
  const { data: student } = await svc.from("people").select("id").eq("id", studentId).eq("ghl_location_id", tenantKey).maybeSingle();
  if (!student) return { recorded: false, amountCents: amount, studentId, reason: "unknown_student" };
  const pi = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? s.id;
  const { error } = await svc.from("ledger_entries").insert({
    ghl_location_id: tenantKey, student_id: studentId, kind: "payment", method: "card",
    description: "Online payment · card", amount_cents: -amount, created_by: "stripe", external_ref: `stripe:pi:${pi}`,
  });
  if (error) {
    if (error.code === "23505") return { recorded: false, amountCents: amount, studentId, reason: "duplicate" };
    console.error("[payments] could not record payment", error.message);
    throw new Error("ledger insert failed");
  }
  await sendPaymentReceivedEmail(tenantKey, studentId, amount).catch((e) => console.error("[payments] receipt email failed", e));
  return { recorded: true, amountCents: amount, studentId };
}

/** Return page: fetch the session straight from Stripe (trusted) and record it if paid. */
export async function confirmCheckoutReturn(tenantKey: string, sessionId: string): Promise<(RecordResult & { status: "paid" | "pending" | "unknown" }) | { status: "card_saved"; card: string; amountCents: 0 }> {
  const org = await orgForTenant(tenantKey);
  if (!org?.stripe_account_id || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return { status: "unknown", recorded: false, amountCents: 0, studentId: null };
  const r = await stripe<CheckoutSession>("GET", `checkout/sessions/${sessionId}`, {}, { account: org.stripe_account_id });
  if (!r.ok || r.data.metadata?.fl_tenant !== tenantKey) return { status: "unknown", recorded: false, amountCents: 0, studentId: null };
  if (r.data.mode === "setup") {
    const saved = await recordAutopaySetup(org.stripe_account_id, r.data);
    return saved.saved && saved.card ? { status: "card_saved", card: saved.card, amountCents: 0 } : { status: "unknown", recorded: false, amountCents: 0, studentId: null };
  }
  if (r.data.payment_status !== "paid") return { status: "pending", recorded: false, amountCents: r.data.amount_total ?? 0, studentId: r.data.metadata?.fl_student ?? null };
  const rec = await recordCheckoutPayment(org.stripe_account_id, r.data);
  return { ...rec, status: "paid" };
}

type Charge = { id: string; payment_intent: string | null; refunds?: { data: { id: string; amount: number; status: string }[] } };

/** charge.refunded: each refund adds the amount back to what the student owes (once per refund). */
export async function recordRefunds(accountId: string, charge: Charge): Promise<number> {
  if (!charge.payment_intent) return 0;
  const svc = createServiceClient();
  const { data: pay } = await svc.from("ledger_entries").select("ghl_location_id, student_id").eq("external_ref", `stripe:pi:${charge.payment_intent}`).maybeSingle();
  if (!pay) return 0;
  const org = await orgForTenant(String(pay.ghl_location_id));
  if (org?.stripe_account_id !== accountId) return 0;
  let refunds = charge.refunds?.data;
  if (!refunds) {
    const r = await stripe<{ data: { id: string; amount: number; status: string }[] }>("GET", "refunds", { charge: charge.id, limit: 100 }, { account: accountId });
    refunds = r.ok ? r.data.data : [];
  }
  let n = 0;
  for (const rf of refunds.filter((x) => x.status === "succeeded" || x.status === "pending")) {
    const { error } = await svc.from("ledger_entries").insert({
      ghl_location_id: pay.ghl_location_id, student_id: pay.student_id, kind: "adjustment",
      description: "Refund · card", amount_cents: rf.amount, reason: "Refunded in Stripe", created_by: "stripe", external_ref: `stripe:re:${rf.id}`,
    });
    if (!error) n++;
    else if (error.code !== "23505") console.error("[payments] could not record refund", error.message);
  }
  return n;
}

/** A lost dispute takes the money back: the student owes it again. */
export async function recordLostDispute(accountId: string, d: { id: string; amount: number; status: string; payment_intent: string | null }): Promise<boolean> {
  if (d.status !== "lost" || !d.payment_intent) return false;
  const svc = createServiceClient();
  const { data: pay } = await svc.from("ledger_entries").select("ghl_location_id, student_id").eq("external_ref", `stripe:pi:${d.payment_intent}`).maybeSingle();
  if (!pay) return false;
  const org = await orgForTenant(String(pay.ghl_location_id));
  if (org?.stripe_account_id !== accountId) return false;
  const { error } = await svc.from("ledger_entries").insert({
    ghl_location_id: pay.ghl_location_id, student_id: pay.student_id, kind: "adjustment",
    description: "Card payment disputed (lost)", amount_cents: d.amount, reason: "Chargeback", created_by: "stripe", external_ref: `stripe:dp:${d.id}`,
  });
  return !error;
}
