"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Ban, Loader2, Minus, Plus, Wallet } from "lucide-react";
import { addCharge, addCredit, recordPayment, voidEntry } from "@/lib/billing/actions";
import type { LedgerEntry, StudentAccount } from "@/lib/billing/load";
import { money, parseDollars } from "@/lib/billing/pricing";

const field = "h-11 w-full rounded-lg border border-line bg-panel-2 px-3 text-sm text-ink focus:border-emerald-500 focus:outline-none";
const lbl = "mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-3";
type Mode = "payment" | "charge" | "credit";

function EntryForm({ studentId, mode, onDone }: { studentId: string; mode: Mode; onDone: () => void }) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "check" | "card" | "other">("card");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseDollars(amount);
    if (cents === null || cents === "invalid" || cents <= 0) return setError("Enter a dollar amount, like 150 or 89.50");
    setError(null);
    start(async () => {
      const r = mode === "payment" ? await recordPayment({ studentId, amountCents: cents, method, note: text.trim() || undefined })
        : mode === "charge" ? await addCharge({ studentId, amountCents: cents, description: text })
        : await addCredit({ studentId, amountCents: cents, reason: text });
      if (!r.ok) return setError(r.message);
      router.refresh();
      onDone();
    });
  }
  const title = { payment: "Record a payment", charge: "Add a charge", credit: "Give a credit" }[mode];
  const textLabel = { payment: "Note (optional)", charge: "What for", credit: "Reason" }[mode];
  const placeholder = { payment: "e.g. Check #1042", charge: "e.g. Headset rental, checkride fee", credit: "e.g. Refund for cancelled lesson" }[mode];
  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-emerald-500/30 bg-panel p-4">
      <h2 className="text-base font-bold text-ink">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-[9rem_1fr_10rem]">
        <div><label className={lbl} htmlFor="e-amt">Amount $</label><input id="e-amt" inputMode="decimal" autoFocus className={`${field} font-mono`} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></div>
        <div><label className={lbl} htmlFor="e-text">{textLabel}</label><input id="e-text" className={field} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} required={mode !== "payment"} /></div>
        {mode === "payment" && (
          <div><label className={lbl} htmlFor="e-method">Paid by</label><select id="e-method" className={field} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}><option value="card">Card (at desk)</option><option value="cash">Cash</option><option value="check">Check</option><option value="other">Other</option></select></div>
        )}
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-60">{pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Save</button>
        <button type="button" onClick={onDone} className="inline-flex min-h-[44px] items-center rounded-lg border border-line bg-panel-2 px-4 text-sm font-semibold text-ink-2">Cancel</button>
      </div>
    </form>
  );
}

function EntryRow({ e, tz }: { e: LedgerEntry; tz: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const when = new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(e.createdAtMs);
  const canVoid = !e.voided && !e.voidsEntryId;
  return (
    <li className="px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-sm ${e.voided ? "text-ink-3 line-through" : "text-ink"}`}>{e.description}</p>
          <p className="text-xs text-ink-3">
            {when}{e.kind === "payment" ? " · payment" : e.kind === "adjustment" ? " · adjustment" : ""}
            {e.reservationId && <> · <Link href={`/receipt/${e.reservationId}`} className="text-emerald-400 hover:underline">receipt</Link></>}
            {e.voided && " · voided"}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={`font-mono text-sm font-semibold tabular-nums ${e.amountCents < 0 ? "text-emerald-300" : "text-ink"}`}>{money(e.amountCents)}</span>
          {canVoid && !confirming && <button type="button" onClick={() => setConfirming(true)} aria-label={`Void ${e.description}`} className="rounded-lg p-1.5 text-ink-3 hover:bg-white/5 hover:text-red-300"><Ban className="h-4 w-4" aria-hidden /></button>}
        </div>
      </div>
      {confirming && (
        <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={(ev) => { ev.preventDefault(); start(async () => { const r = await voidEntry({ entryId: e.id, reason }); if (!r.ok) setError(r.message); else { setConfirming(false); router.refresh(); } }); }}>
          <input autoFocus className="h-10 min-w-[14rem] flex-1 rounded-lg border border-line bg-panel-2 px-3 text-sm" placeholder="Why are you voiding this?" value={reason} onChange={(ev) => setReason(ev.target.value)} />
          <button type="submit" disabled={pending} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-sm font-semibold text-white disabled:opacity-60">{pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Void</button>
          <button type="button" onClick={() => setConfirming(false)} className="h-10 rounded-lg border border-line px-3 text-sm">Keep</button>
          {error && <p role="alert" className="w-full text-sm text-red-300">{error}</p>}
        </form>
      )}
    </li>
  );
}

export default function StudentAccountClient({ account }: { account: StudentAccount }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const b = account.balanceCents;
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-3 md:p-6">
      <Link href="/billing" className="inline-flex items-center gap-1 text-sm font-semibold text-ink-2 hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> Billing</Link>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-ink"><Wallet className="h-5 w-5 text-emerald-400" aria-hidden /> {account.student.name}</h1>
          {account.student.email && <p className="text-sm text-ink-3">{account.student.email}</p>}
          <p className={`mt-1 text-xs font-semibold ${account.autopay.failed ? "text-amber-200" : account.autopay.card ? "text-emerald-300" : "text-ink-3"}`}>
            {account.autopay.card ? (account.autopay.failed ? `Auto-pay: ${account.autopay.card} declined last flight` : `Auto-pay on · ${account.autopay.card}`) : "Auto-pay off"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">{b < 0 ? "Credit" : "Balance due"}</p>
          <p className={`font-mono text-2xl font-bold tabular-nums ${b > 0 ? "text-amber-200" : b < 0 ? "text-emerald-300" : "text-ink"}`}>{money(Math.abs(b))}</p>
        </div>
      </header>

      {!account.ready && <p role="alert" className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm text-amber-200">Billing isn&apos;t switched on for this database yet.</p>}

      {account.ready && (mode ? (
        <EntryForm studentId={account.student.id} mode={mode} onDone={() => setMode(null)} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setMode("payment")} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-canvas hover:bg-emerald-400"><Wallet className="h-4 w-4" aria-hidden /> Record payment</button>
          <button type="button" onClick={() => setMode("charge")} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-panel px-4 text-sm font-semibold text-ink"><Plus className="h-4 w-4" aria-hidden /> Add charge</button>
          <button type="button" onClick={() => setMode("credit")} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-panel px-4 text-sm font-semibold text-ink"><Minus className="h-4 w-4" aria-hidden /> Give credit</button>
        </div>
      ))}

      <section aria-label="Account history">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-2">History</h2>
        {account.entries.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-panel p-5 text-center text-sm text-ink-2">Nothing yet. Charges appear here automatically when this student&apos;s flights are checked in.</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">{account.entries.map((e) => <EntryRow key={e.id} e={e} tz={account.timezone} />)}</ul>
        )}
      </section>
    </main>
  );
}
