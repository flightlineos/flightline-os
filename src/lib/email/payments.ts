import "server-only";
import { money } from "@/lib/billing/pricing";
import { createServiceClient } from "@/lib/supabase/service";
import { appUrl } from "./account";
import { renderEmail } from "./layout";
import { sendEmail } from "./send";
import { isDemoTenant } from "@/lib/demo/tenant";

/** "Payment received" to the student after an online payment, with their new balance. */
export async function sendPaymentReceivedEmail(tenantKey: string, studentId: string, amountCents: number): Promise<void> {
  if (isDemoTenant(tenantKey)) return;
  const svc = createServiceClient();
  const [p, o, l] = await Promise.all([
    svc.from("people").select("full_name, email").eq("id", studentId).eq("ghl_location_id", tenantKey).maybeSingle(),
    svc.from("organizations").select("name, contact_email").eq("tenant_key", tenantKey).maybeSingle(),
    svc.from("ledger_entries").select("amount_cents").eq("ghl_location_id", tenantKey).eq("student_id", studentId),
  ]);
  const to = p.data?.email as string | null | undefined;
  if (!to) return;
  const school = String(o.data?.name ?? "Your flight school");
  const balance = ((l.data ?? []) as { amount_cents: number }[]).reduce((s, e) => s + Number(e.amount_cents), 0);
  const { html, text } = renderEmail({
    preheader: `Payment received · ${money(amountCents)}`,
    heading: "Payment received",
    intro: `Thanks, ${String(p.data?.full_name ?? "").split(" ")[0] || "there"}. ${school} received your card payment.`,
    rows: [["Paid", money(amountCents)], [balance < 0 ? "Account credit" : "Balance due", money(Math.abs(balance))]],
    cta: { label: "View my account", url: appUrl("/") },
    outro: "Your card statement will show the charge from your flight school.",
    footer: `${school} · sent by Flightline`,
  });
  await sendEmail({ to, subject: `Payment received: ${money(amountCents)}`, html, text, replyTo: (o.data?.contact_email as string | null) ?? undefined });
}

/** The school turned auto-pay back on: students whose card is still saved are told before their next flight. */
export async function sendAutopayBackOnEmails(tenantKey: string): Promise<void> {
  if (isDemoTenant(tenantKey)) return;
  const svc = createServiceClient();
  const { data: o } = await svc.from("organizations").select("name, contact_email, stripe_account_id").eq("tenant_key", tenantKey).maybeSingle();
  if (!o?.stripe_account_id) return;
  const { data: people, error } = await svc.from("people").select("full_name, email, autopay_card_label")
    .eq("ghl_location_id", tenantKey).eq("active", true).eq("autopay_account_id", o.stripe_account_id).not("autopay_pm_id", "is", null).not("email", "is", null);
  if (error) { console.error("[email] auto-pay notice list failed", error.message); return; }
  const school = String(o.name);
  for (const p of people ?? []) {
    const card = String(p.autopay_card_label ?? "saved card");
    const { html, text } = renderEmail({
      preheader: `Your ${card} will be charged after each flight`,
      heading: "Auto-pay is back on",
      intro: `Hi ${String(p.full_name ?? "").split(" ")[0] || "there"}, ${school} turned auto-pay back on. Your ${card} is still saved, so it will be charged after each flight you complete.`,
      cta: { label: "Review auto-pay", url: appUrl("/#account") },
      outro: "Don't want that? Open your account and choose Turn off. Your card is removed right away.",
      footer: `${school} · sent by Flightline`,
    });
    const r = await sendEmail({ to: String(p.email), subject: `${school} turned auto-pay back on`, html, text, replyTo: (o.contact_email as string | null) ?? undefined });
    if (!r.ok) console.error("[email] auto-pay notice not sent", tenantKey);
  }
}
