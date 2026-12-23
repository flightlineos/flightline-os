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
