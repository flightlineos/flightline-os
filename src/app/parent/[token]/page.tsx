import type { Metadata } from "next";
import { CalendarClock, NotebookPen, Wallet } from "lucide-react";
import { loadParentView } from "@/lib/parents/load";
import { confirmCheckoutReturn } from "@/lib/payments/connect";
import { money } from "@/lib/billing/pricing";
import ProgressCard from "@/components/training/ProgressCard";
import LessonNotes from "@/components/training/LessonNotes";
import PayOnline from "@/components/billing/PayOnline";

export const dynamic = "force-dynamic";
// The URL is the credential: keep it out of search engines and out of Referer headers.
export const metadata: Metadata = { title: "Flight training · FlightLine", robots: { index: false, follow: false }, referrer: "no-referrer" };

const TYPE: Record<string, string> = { dual: "Lesson", solo: "Solo flight", ground: "Ground lesson", sim: "Simulator" };

export default async function ParentPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ session_id?: string; pay?: string }> }) {
  const { token } = await params;
  const { session_id, pay } = await searchParams;
  let paidNotice: string | null = null;
  const first = await loadParentView(token);
  if (first && session_id) {
    const r = await confirmCheckoutReturn(first.locationId, session_id).catch(() => null);
    if (r?.status === "paid") paidNotice = `Thank you. ${money(r.amountCents)} was paid.`;
    else if (r?.status === "pending") paidNotice = "Your payment is processing. It will show here shortly.";
  }
  const v = paidNotice ? await loadParentView(token) : first;

  if (!v) {
    return (
      <main className="mx-auto max-w-lg p-6">
        <h1 className="text-xl font-bold text-ink">This link isn&apos;t active</h1>
        <p className="mt-2 text-sm text-ink-2">It may have been replaced with a newer one. Ask the flight school to send you a new link.</p>
      </main>
    );
  }
  const name = v.student.name.split(" ")[0];
  const fmt = (ms: number) => new Intl.DateTimeFormat("en-US", { timeZone: v.timezone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(ms);
  const acct = v.account?.ready ? v.account : null;

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-3 sm:p-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">{v.schoolName}</p>
        <h1 className="mt-1 text-2xl font-extrabold text-ink">{name}&apos;s flight training</h1>
        <p className="text-sm text-ink-3">Shared with {v.guardianName ?? "you"} by the school. Read-only; keep this link private.</p>
      </header>

      {(paidNotice || pay === "canceled") && <p role="status" className="rounded-xl bg-emerald-500/10 p-3 text-sm font-medium text-emerald-200">{paidNotice ?? "Payment canceled. Nothing was charged."}</p>}

      {acct && (
        <section aria-label="Account" className="rounded-2xl border border-line bg-panel p-4">
          <div className="flex items-end justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-ink"><Wallet className="h-5 w-5 text-emerald-400" aria-hidden /> Account</h2>
            <p className="text-right">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-3">{acct.balanceCents < 0 ? "Credit" : "Balance due"}</span>
              <span className={`font-mono text-xl font-bold tabular-nums ${acct.balanceCents > 0 ? "text-amber-200" : acct.balanceCents < 0 ? "text-emerald-300" : "text-ink"}`}>{money(Math.abs(acct.balanceCents))}</span>
            </p>
          </div>
          {acct.entries.length > 0 && (
            <ul className="mt-3 divide-y divide-line text-sm">
              {acct.entries.slice(0, 8).map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-1.5">
                  <span className={`min-w-0 truncate ${e.voided ? "text-ink-3 line-through" : "text-ink-2"}`}>{new Intl.DateTimeFormat("en-US", { timeZone: v.timezone, month: "short", day: "numeric" }).format(e.createdAtMs)} · {e.description}</span>
                  <span className={`shrink-0 font-mono tabular-nums ${e.amountCents < 0 ? "text-emerald-300" : "text-ink"}`}>{money(e.amountCents)}</span>
                </li>
              ))}
            </ul>
          )}
          {v.canPayOnline ? <PayOnline balanceCents={acct.balanceCents} parentToken={v.token} /> : acct.balanceCents > 0 && <p className="mt-2 text-xs text-ink-3">Pay at the front desk{v.schoolEmail ? `, or email ${v.schoolEmail}` : ""}.</p>}
        </section>
      )}

      <section aria-label="Upcoming lessons" className="rounded-2xl border border-line bg-panel p-4">
        <h2 className="flex items-center gap-2 text-base font-bold text-ink"><CalendarClock className="h-5 w-5 text-emerald-400" aria-hidden /> Coming up</h2>
        {v.upcoming.length === 0 ? <p className="mt-2 text-sm text-ink-3">Nothing booked right now.</p> : (
          <ul className="mt-2 divide-y divide-line text-sm">
            {v.upcoming.map((f) => (
              <li key={f.id} className="py-2">
                <p className="font-semibold text-ink">{fmt(f.startMs)}</p>
                <p className="text-ink-3">{TYPE[f.flightType] ?? "Flight"}{f.tail ? ` · ${f.tail}` : ""}{f.cfiName ? ` · with ${f.cfiName}` : ""}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {v.progress && (v.progress.totals.flights > 0 || v.progress.hasPrior) && <ProgressCard p={v.progress} />}

      {v.lessons.length > 0 && (
        <section aria-label="Lesson notes" className="rounded-2xl border border-line bg-panel p-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-ink"><NotebookPen className="h-5 w-5 text-sky-300" aria-hidden /> Lesson notes</h2>
          <div className="mt-2 space-y-2">{v.lessons.map((d) => <LessonNotes key={d.id} d={d} />)}</div>
        </section>
      )}

      <p className="pb-6 text-center text-xs text-ink-3">{v.schoolName} · powered by FlightLine</p>
    </main>
  );
}
