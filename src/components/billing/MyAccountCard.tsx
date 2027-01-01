import Link from "next/link";
import { Wallet } from "lucide-react";
import type { StudentAccount } from "@/lib/billing/load";
import { money } from "@/lib/billing/pricing";
import PayOnline from "./PayOnline";
import AutoPay from "./AutoPay";

/** Student portal: balance and recent activity. Server component (read-only). */
export default function MyAccountCard({ account, canPayOnline = false, notice }: { account: StudentAccount; canPayOnline?: boolean; notice?: string }) {
  if (!account.ready) return null;
  const b = account.balanceCents;
  const recent = account.entries.slice(0, 6);
  return (
    <section id="account" aria-label="My account" className="scroll-mt-4 rounded-2xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-ink"><Wallet className="h-5 w-5 text-emerald-400" aria-hidden /> My account</h2>
        <p className="text-right">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-3">{b < 0 ? "Credit" : "Balance due"}</span>
          <span className={`font-mono text-xl font-bold tabular-nums ${b > 0 ? "text-amber-200" : b < 0 ? "text-emerald-300" : "text-ink"}`}>{money(Math.abs(b))}</span>
        </p>
      </div>
      {recent.length === 0 ? (
        <p className="mt-2 text-sm text-ink-3">No charges yet. Your flights show up here after they&apos;re checked in.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line text-sm">
          {recent.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 py-1.5">
              <span className={`min-w-0 truncate ${e.voided ? "text-ink-3 line-through" : "text-ink-2"}`}>
                {new Intl.DateTimeFormat("en-US", { timeZone: account.timezone, month: "short", day: "numeric" }).format(e.createdAtMs)} · {e.description}
                {e.reservationId && <> · <Link href={`/receipt/${e.reservationId}`} className="text-emerald-400 hover:underline">receipt</Link></>}
              </span>
              <span className={`shrink-0 font-mono tabular-nums ${e.amountCents < 0 ? "text-emerald-300" : "text-ink"}`}>{money(e.amountCents)}</span>
            </li>
          ))}
        </ul>
      )}
      {notice && <p role="status" className="mt-2 rounded-lg bg-panel-2 p-2 text-xs text-ink-2">{notice}</p>}
      {((canPayOnline && account.autopay.allowed) || account.autopay.saved) && <AutoPay autopay={account.autopay} available={canPayOnline && account.autopay.allowed} />}
      {canPayOnline ? <PayOnline balanceCents={b} /> : b > 0 && <p className="mt-2 text-xs text-ink-3">Pay at the front desk. Questions about a charge? Ask your school.</p>}
    </section>
  );
}
