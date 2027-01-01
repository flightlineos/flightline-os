import "server-only";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/service";
import { stripe } from "./stripe";
import { autopayAmountCents, cardLabel } from "./stripe-core";
import { MAX_PAYMENT_CENTS } from "./connect";

/**
 * Auto-pay: a student saves a card once (Stripe Checkout in setup mode, on the school's own Stripe
 * account) and every checked-in flight is charged to it. Flightline stores only Stripe ids and a
 * "Visa ••4242" label. Each flight is charged at most once, and never more than the flight cost or
 * what the student owes, whichever is less (account credit is used first).
 */

/** allowed: the school lets students use auto-pay (Billing → Auto-pay). card: the saved card, if auto-pay is on.
 * saved: a card on file either way, so a student can remove it even after the school turns auto-pay off. */
export type AutopayInfo = { allowed: boolean; card: string | null; saved: string | null; failed: boolean };
export type AutopayOutcome =
  | { status: "off" | "nothing_due" | "skipped" }
  | { status: "paid" | "pending"; amountCents: number; card: string }
  | { status: "declined"; card: string; message: string };

type Org = { id: string; name: string; stripe_account_id: string | null; stripe_charges_enabled: boolean | null };
type Person = { id: string; full_name: string; email: string | null; stripe_customer_id: string | null; autopay_account_id: string | null; autopay_pm_id: string | null; autopay_card_label: string | null; autopay_failed_at: string | null };

const appUrl = (p: string) => `${env().APP_URL.replace(/\/+$/, "")}${p}`;

async function org(tenantKey: string): Promise<Org | null> {
  const { data } = await createServiceClient().from("organizations").select("id, name, stripe_account_id, stripe_charges_enabled").eq("tenant_key", tenantKey).maybeSingle();
  return (data as Org | null) ?? null;
}

/** Whether the school lets students use auto-pay. Off by default, and off if the setting can't be read. */
export async function schoolAllowsAutopay(tenantKey: string): Promise<boolean> {
  const { data, error } = await createServiceClient().from("organizations").select("allow_autopay").eq("tenant_key", tenantKey).maybeSingle();
  return !error && data?.allow_autopay === true;
}

async function person(tenantKey: string, studentId: string): Promise<Person | null> {
  const { data, error } = await createServiceClient().from("people")
    .select("id, full_name, email, stripe_customer_id, autopay_account_id, autopay_pm_id, autopay_card_label, autopay_failed_at")
    .eq("ghl_location_id", tenantKey).eq("id", studentId).maybeSingle();
  if (error) return null; // before the migration runs
  return (data as Person | null) ?? null;
}

/** Saved card for display. A card saved on a Stripe account the school no longer uses counts as none. */
export async function getAutopayInfo(tenantKey: string, studentId: string): Promise<AutopayInfo> {
  const [p, o, allowed] = await Promise.all([person(tenantKey, studentId), org(tenantKey), schoolAllowsAutopay(tenantKey)]);
  const on = allowed && !!p?.autopay_pm_id && !!o?.stripe_account_id && p.autopay_account_id === o.stripe_account_id;
  return { allowed, saved: p?.autopay_pm_id ? p.autopay_card_label ?? "Card" : null, card: on ? p!.autopay_card_label ?? "Card" : null, failed: on && !!p!.autopay_failed_at };
}

/** Student: Stripe-hosted page to save a card for auto-pay. Returns its URL. */
export async function startAutopaySetup(p: { tenantKey: string; studentId: string }): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const o = await org(p.tenantKey);
  if (!o?.stripe_account_id || !o.stripe_charges_enabled) return { ok: false, message: "Your school isn't set up for online payments yet." };
  if (!(await schoolAllowsAutopay(p.tenantKey))) return { ok: false, message: "Your school doesn't offer auto-pay. You can still pay by card anytime." };
  const me = await person(p.tenantKey, p.studentId);
  if (!me) return { ok: false, message: "Your student account isn't set up yet. Ask your school." };
  const acct = o.stripe_account_id;
  let customer = me.autopay_account_id === acct ? me.stripe_customer_id : null;
  if (!customer) {
    const c = await stripe<{ id: string }>("POST", "customers", {
      name: me.full_name, email: me.email ?? undefined, metadata: { fl_tenant: p.tenantKey, fl_student: me.id },
    }, { account: acct, idempotencyKey: `fl-cus-${me.id}-${acct}` });
    if (!c.ok) return { ok: false, message: "Couldn't start auto-pay. Try again in a minute." };
    customer = c.data.id;
    // Remember the customer now; the card itself is saved when Stripe confirms it.
    await createServiceClient().from("people").update({ stripe_customer_id: customer, autopay_account_id: acct, autopay_pm_id: null, autopay_card_label: null })
      .eq("id", me.id).eq("ghl_location_id", p.tenantKey);
  }
  const meta = { fl_tenant: p.tenantKey, fl_student: me.id, fl_kind: "autopay_setup" };
  const r = await stripe<{ url: string }>("POST", "checkout/sessions", {
    mode: "setup",
    customer,
    payment_method_types: ["card"],
    success_url: appUrl("/pay/done?session_id={CHECKOUT_SESSION_ID}"),
    cancel_url: appUrl("/?pay=canceled#account"),
    metadata: meta,
    setup_intent_data: { metadata: meta, description: `${o.name} auto-pay` },
  }, { account: acct });
  return r.ok ? { ok: true, url: r.data.url } : { ok: false, message: "Couldn't start auto-pay. Try again in a minute." };
}

type SetupSession = { id: string; mode?: string; status?: string | null; customer?: string | null; setup_intent?: string | { id: string } | null; metadata: Record<string, string> | null };
type SetupIntent = { id: string; status: string; customer: string | null; payment_method: string | { id: string; customer?: string | null; card?: { brand?: string; last4?: string } } | null };

/** A completed setup-mode Checkout Session: save its card as the student's auto-pay card. Idempotent. */
export async function recordAutopaySetup(accountId: string, s: SetupSession): Promise<{ saved: boolean; card: string | null; reason?: string }> {
  const tenantKey = s.metadata?.fl_tenant; const studentId = s.metadata?.fl_student;
  if (s.mode !== "setup" || s.metadata?.fl_kind !== "autopay_setup" || !tenantKey || !studentId) return { saved: false, card: null, reason: "not_ours" };
  if (s.status !== "complete") return { saved: false, card: null, reason: "incomplete" };
  const o = await org(tenantKey);
  if (!o || o.stripe_account_id !== accountId) return { saved: false, card: null, reason: "account_mismatch" };
  const me = await person(tenantKey, studentId);
  if (!me) return { saved: false, card: null, reason: "unknown_student" };
  const siId = typeof s.setup_intent === "string" ? s.setup_intent : s.setup_intent?.id;
  if (!siId) return { saved: false, card: null, reason: "no_setup_intent" };
  const si = await stripe<SetupIntent>("GET", `setup_intents/${encodeURIComponent(siId)}`, { expand: ["payment_method"] }, { account: accountId });
  if (!si.ok || si.data.status !== "succeeded" || !si.data.payment_method) return { saved: false, card: null, reason: "setup_not_succeeded" };
  const pm = si.data.payment_method;
  // A card the student later removed is detached from its customer: an old return page or a webhook
  // redelivery must not switch auto-pay back on.
  if (typeof pm !== "string" && pm.customer === null) return { saved: false, card: null, reason: "card_removed" };
  const pmId = typeof pm === "string" ? pm : pm.id;
  const card = typeof pm === "string" ? "Card" : cardLabel(pm.card);
  const customer = si.data.customer ?? s.customer ?? me.stripe_customer_id;
  if (me.autopay_pm_id === pmId) return { saved: true, card };
  const { error } = await createServiceClient().from("people").update({
    stripe_customer_id: customer, autopay_account_id: accountId, autopay_pm_id: pmId, autopay_card_label: card, autopay_failed_at: null,
  }).eq("id", me.id).eq("ghl_location_id", tenantKey);
  if (error) throw new Error(`could not save auto-pay card: ${error.message}`);
  if (me.autopay_pm_id && me.autopay_account_id === accountId) await detach(accountId, me.autopay_pm_id);
  return { saved: true, card };
}

async function detach(accountId: string, pmId: string) {
  const r = await stripe("POST", `payment_methods/${encodeURIComponent(pmId)}/detach`, {}, { account: accountId });
  if (!r.ok) console.warn("[autopay] could not detach old card", r.message);
}

/** Student: turn auto-pay off and remove the saved card from the school's Stripe account. */
export async function disableAutopay(tenantKey: string, studentId: string): Promise<void> {
  const me = await person(tenantKey, studentId);
  if (!me?.autopay_pm_id) return;
  await createServiceClient().from("people").update({ autopay_pm_id: null, autopay_card_label: null, autopay_failed_at: null }).eq("id", me.id).eq("ghl_location_id", tenantKey);
  if (me.autopay_account_id) await detach(me.autopay_account_id, me.autopay_pm_id);
}

type PaymentIntent = { id: string; status: string; amount: number; currency: string; metadata: Record<string, string> | null };

async function recordPayment(tenantKey: string, studentId: string, piId: string, amount: number, card: string): Promise<boolean> {
  const { error } = await createServiceClient().from("ledger_entries").insert({
    ghl_location_id: tenantKey, student_id: studentId, kind: "payment", method: "card",
    description: `Auto-pay · ${card}`.slice(0, 300), amount_cents: -amount, created_by: "stripe", external_ref: `stripe:pi:${piId}`,
  });
  if (error && error.code !== "23505") throw new Error(`could not record auto-pay: ${error.message}`);
  return !error;
}

/**
 * Right after a flight's charges are final: charge the student's saved card. Runs at most once per
 * flight (claimed on the reservation before calling Stripe). Never throws.
 */
export async function chargeAfterCheckin(tenantKey: string, reservationId: string): Promise<AutopayOutcome> {
  try {
    const svc = createServiceClient();
    const { data: r } = await svc.from("reservations").select("id, student_id").eq("ghl_location_id", tenantKey).eq("id", reservationId).maybeSingle();
    if (!r?.student_id) return { status: "off" };
    const studentId = String(r.student_id);
    const [me, o, allowed] = await Promise.all([person(tenantKey, studentId), org(tenantKey), schoolAllowsAutopay(tenantKey)]);
    // The school turned auto-pay off: saved cards stay saved, but nothing is charged automatically.
    if (!allowed) return { status: "off" };
    if (!me?.autopay_pm_id || !me.stripe_customer_id || !o?.stripe_account_id || !o.stripe_charges_enabled || me.autopay_account_id !== o.stripe_account_id) return { status: "off" };
    const card = me.autopay_card_label ?? "Card";

    const [{ data: flight }, { data: all }] = await Promise.all([
      svc.from("ledger_entries").select("amount_cents").eq("ghl_location_id", tenantKey).eq("reservation_id", reservationId),
      svc.from("ledger_entries").select("amount_cents").eq("ghl_location_id", tenantKey).eq("student_id", studentId),
    ]);
    const sum = (rows: { amount_cents: number }[] | null) => (rows ?? []).reduce((t, x) => t + Number(x.amount_cents), 0);
    const amount = autopayAmountCents(sum(flight), sum(all), MAX_PAYMENT_CENTS);
    if (!amount) return { status: "nothing_due" };

    const { data: claimed } = await svc.from("reservations").update({ autopay_attempted_at: new Date().toISOString() })
      .eq("id", reservationId).eq("ghl_location_id", tenantKey).is("autopay_attempted_at", null).select("id");
    if (!claimed?.length) return { status: "skipped" };

    const meta = { fl_tenant: tenantKey, fl_student: studentId, fl_kind: "autopay", fl_reservation: reservationId };
    const pi = await stripe<PaymentIntent>("POST", "payment_intents", {
      amount, currency: "usd", customer: me.stripe_customer_id, payment_method: me.autopay_pm_id,
      off_session: true, confirm: true, description: `${o.name} · flight`, metadata: meta,
    }, { account: o.stripe_account_id, idempotencyKey: `fl-autopay-${reservationId}` });

    if (pi.ok && pi.data.status === "succeeded") {
      await recordPayment(tenantKey, studentId, pi.data.id, amount, card);
      if (me.autopay_failed_at) await svc.from("people").update({ autopay_failed_at: null }).eq("id", studentId).eq("ghl_location_id", tenantKey);
      return { status: "paid", amountCents: amount, card };
    }
    if (pi.ok && pi.data.status === "processing") return { status: "pending", amountCents: amount, card };
    if (pi.ok || pi.status === 402 || pi.error?.code === "card_declined" || pi.error?.code === "authentication_required") {
      // Declined, or the bank wants the student present (3-D Secure): leave it on the account.
      await svc.from("people").update({ autopay_failed_at: new Date().toISOString() }).eq("id", studentId).eq("ghl_location_id", tenantKey);
      const message = !pi.ok && pi.error?.code === "authentication_required" ? "Your bank asked to confirm this charge" : "Your card was declined";
      return { status: "declined", card, message };
    }
    console.error("[autopay] charge failed", pi.status, pi.message);
    return { status: "skipped" };
  } catch (e) {
    console.error("[autopay] failed", e);
    return { status: "skipped" };
  }
}

/** Webhook payment_intent.succeeded: records auto-pay charges that finished later (or a lost response). */
export async function recordAutopayIntent(accountId: string, pi: PaymentIntent): Promise<boolean> {
  const tenantKey = pi.metadata?.fl_tenant; const studentId = pi.metadata?.fl_student;
  if (pi.metadata?.fl_kind !== "autopay" || !tenantKey || !studentId || pi.status !== "succeeded" || pi.currency !== "usd" || pi.amount <= 0) return false;
  const o = await org(tenantKey);
  if (o?.stripe_account_id !== accountId) return false;
  const me = await person(tenantKey, studentId);
  if (!me) return false;
  return recordPayment(tenantKey, studentId, pi.id, pi.amount, me.autopay_card_label ?? "Card");
}
