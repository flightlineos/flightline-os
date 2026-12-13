"use server";

import { z } from "zod";
import { fail, guard, invalid, type ActionResult } from "@/lib/actions/common";
import { requireRole } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";
import { env } from "@/lib/env";
import { stripe } from "./stripe";
import { disableAutopay, startAutopaySetup } from "./autopay";
import { revalidatePath } from "next/cache";
import { createBalanceCheckout, MAX_PAYMENT_CENTS, MIN_PAYMENT_CENTS, startOnboarding } from "./connect";
import { DEMO_OFF, isDemoTenant } from "@/lib/demo/tenant";

/** Admin: connect (or finish connecting) the school's Stripe account. Returns Stripe's onboarding URL. */
export async function connectStripe(): Promise<ActionResult<{ url: string }>> {
  return guard<{ url: string }>(async () => {
    const s = await requireRole("admin");
    if (isDemoTenant(s.locationId)) return fail("DEMO", DEMO_OFF);
    const r = await startOnboarding(s.locationId);
    return r.ok ? { ok: true, url: r.url } : fail("STRIPE", r.message);
  });
}

const PayInput = z.object({ amountCents: z.number().int().min(MIN_PAYMENT_CENTS, "The minimum is $5").max(MAX_PAYMENT_CENTS, "That's more than one online payment allows") });

/** Student: pay toward (or prepay) their account. Returns the Stripe Checkout URL. */
export async function payMyBalance(input: unknown): Promise<ActionResult<{ url: string }>> {
  return guard<{ url: string }>(async () => {
    const p = PayInput.safeParse(input);
    if (!p.success) return invalid(p.error);
    const s = await requireRole("student");
    if (isDemoTenant(s.locationId)) return fail("DEMO", DEMO_OFF);
    const { data: me } = await createServiceClient().from("people").select("id, email").eq("ghl_location_id", s.locationId).eq("ghl_user_id", s.userId).eq("role", "student").maybeSingle();
    if (!me) return fail("NOT_PROVISIONED", "Your student account isn't set up yet. Ask your school.");
    const r = await createBalanceCheckout({ tenantKey: s.locationId, studentId: String(me.id), studentEmail: (me.email as string | null) ?? s.email ?? null, amountCents: p.data.amountCents });
    return r.ok ? { ok: true, url: r.url } : fail("STRIPE", r.message);
  });
}

async function myStudentId(): Promise<{ tenantKey: string; studentId: string } | null> {
  const s = await requireRole("student");
  const { data: me } = await createServiceClient().from("people").select("id").eq("ghl_location_id", s.locationId).eq("ghl_user_id", s.userId).eq("role", "student").maybeSingle();
  return me ? { tenantKey: s.locationId, studentId: String(me.id) } : null;
}

/** Student: save a card for auto-pay (or replace it). Returns Stripe's hosted page URL. */
export async function startAutopay(): Promise<ActionResult<{ url: string }>> {
  return guard<{ url: string }>(async () => {
    const me = await myStudentId();
    if (!me) return fail("NOT_PROVISIONED", "Your student account isn't set up yet. Ask your school.");
    if (isDemoTenant(me.tenantKey)) return fail("DEMO", DEMO_OFF);
    const r = await startAutopaySetup(me);
    return r.ok ? { ok: true, url: r.url } : fail("STRIPE", r.message);
  });
}

/** Student: turn auto-pay off and remove the saved card. */
export async function turnOffAutopay(): Promise<ActionResult> {
  return guard(async () => {
    const me = await myStudentId();
    if (!me) return fail("NOT_PROVISIONED", "Your student account isn't set up yet. Ask your school.");
    await disableAutopay(me.tenantKey, me.studentId);
    revalidatePath("/");
    return { ok: true };
  });
}

/** Admin: open Stripe's billing portal for the school's FlightLine subscription (card, invoices, cancel). */
export async function openSubscriptionPortal(): Promise<ActionResult<{ url: string }>> {
  return guard<{ url: string }>(async () => {
    const s = await requireRole("admin");
    if (isDemoTenant(s.locationId)) return fail("DEMO", DEMO_OFF);
    const { data } = await createServiceClient().from("organizations").select("stripe_customer_id").eq("tenant_key", s.locationId).maybeSingle();
    const customer = (data?.stripe_customer_id as string | null | undefined) ?? null;
    if (!customer) return fail("NO_SUBSCRIPTION", "We couldn't find a subscription for this school. Email support@flightlineos.com and we'll sort it out.");
    const r = await stripe<{ url: string }>("POST", "billing_portal/sessions", { customer, return_url: `${env().APP_URL.replace(/\/+$/, "")}/billing` });
    return r.ok ? { ok: true, url: r.data.url } : fail("STRIPE", "Couldn't open subscription settings. Try again, or email support@flightlineos.com.");
  });
}
