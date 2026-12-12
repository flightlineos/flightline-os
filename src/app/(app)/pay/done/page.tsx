import Link from "next/link";
import { CheckCircle2, Clock, HelpCircle } from "lucide-react";
import { requirePageSession } from "@/lib/session";
import { money } from "@/lib/billing/pricing";
import { loadMyAccount } from "@/lib/billing/load";
import { confirmCheckoutReturn } from "@/lib/payments/connect";

export const dynamic = "force-dynamic";

/** Stripe sends the student here after paying. Confirms with Stripe directly and records the payment. */
export default async function PayDonePage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const session = await requirePageSession("/pay/done");
  const { session_id = "" } = await searchParams;
  const result = await confirmCheckoutReturn(session.locationId, session_id).catch(() => ({ status: "unknown" as const, amountCents: 0 }));
  const account = result.status === "paid" || result.status === "card_saved" ? await loadMyAccount(session.locationId, session.userId).catch(() => null) : null;

  const ok = result.status === "paid" || result.status === "card_saved";
  const Icon = ok ? CheckCircle2 : result.status === "pending" ? Clock : HelpCircle;
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <span className={`flex h-14 w-14 items-center justify-center rounded-2xl ${ok ? "bg-emerald-500/15 text-emerald-400" : "bg-panel-2 text-ink-2"}`}><Icon className="h-7 w-7" aria-hidden /></span>
      {result.status === "card_saved" ? (
        <>
          <h1 className="text-xl font-bold text-ink">Auto-pay is on</h1>
          <p className="text-sm text-ink-2">Your <strong className="text-ink">{result.card}</strong> will be charged automatically after each flight. Any account credit is used first, and a receipt comes by email every time.</p>
          {account && account.balanceCents > 0 && <p className="text-xs text-ink-3">Your current balance of {money(account.balanceCents)} isn&apos;t charged automatically. You can pay it from your account.</p>}
        </>
      ) : result.status === "paid" ? (
        <>
          <h1 className="text-xl font-bold text-ink">Payment received</h1>
          <p className="text-sm text-ink-2">Thanks! {money(result.amountCents)} was added to your account{account ? <>. {account.balanceCents > 0 ? <>Balance due now: <strong className="font-mono text-ink">{money(account.balanceCents)}</strong></> : account.balanceCents < 0 ? <>You have <strong className="font-mono text-ink">{money(-account.balanceCents)}</strong> in credit</> : "You're all paid up"}.</> : "."}</p>
          <p className="text-xs text-ink-3">A receipt is on its way to your email.</p>
        </>
      ) : result.status === "pending" ? (
        <>
          <h1 className="text-xl font-bold text-ink">Payment processing</h1>
          <p className="text-sm text-ink-2">Your payment is still being confirmed. It will show on your account as soon as it clears.</p>
        </>
      ) : (
        <>
          <h1 className="text-xl font-bold text-ink">We couldn&apos;t confirm that payment</h1>
          <p className="text-sm text-ink-2">If you were charged, it will show on your account shortly. Otherwise, try again from your account.</p>
        </>
      )}
      <Link href="/" className="inline-flex min-h-[44px] items-center rounded-lg bg-emerald-500 px-5 font-semibold text-canvas hover:bg-emerald-400">Back to my account</Link>
    </main>
  );
}
