"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronRight, Loader2, Receipt, Save, Wallet } from "lucide-react";
import { saveAircraftRates, saveInstructorRates } from "@/lib/billing/actions";
import type { AircraftRateRow, BillingOverview, InstructorRateRow } from "@/lib/billing/load";
import { money, parseDollars } from "@/lib/billing/pricing";
import type { PaymentsStatus } from "@/lib/payments/connect";
import OnlinePaymentsCard from "./OnlinePaymentsCard";
import ReplyToCard from "./ReplyToCard";
import AutopaySettingCard from "./AutopaySettingCard";
import ManageSubscriptionButton from "./ManageSubscriptionButton";
import PlanCard from "./PlanCard";
import type { PlanKey } from "@/lib/saas/plans";

const field = "h-10 w-full rounded-lg border border-line bg-panel-2 px-2.5 font-mono text-sm tabular-nums text-ink focus:border-emerald-500 focus:outline-none";
const lbl = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ink-3";
const dollars = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2).replace(/\.00$/, ""));
const day = (ms: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(ms);

function useSaver() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: "Saved" } : { ok: false, text: r.message ?? "Couldn't save" });
      if (r.ok) router.refresh();
    });
  return { pending, msg, setMsg, run };
}

function AircraftRateForm({ a }: { a: AircraftRateRow }) {
  const [rate, setRate] = useState(dollars(a.hourlyRateCents));
  const [basis, setBasis] = useState(a.billingBasis);
  const [fuelBilling, setFuelBilling] = useState(a.fuelBilling);
  const [fuelPrice, setFuelPrice] = useState(dollars(a.fuelPriceCentsPerGal));
  const { pending, msg, setMsg, run } = useSaver();
  function save(e: React.FormEvent) {
    e.preventDefault();
    const r = parseDollars(rate), f = parseDollars(fuelPrice);
    if (r === "invalid" || f === "invalid") return setMsg({ ok: false, text: "Use dollar amounts like 165 or 6.50" });
    if (fuelBilling === "dry" && !f) return setMsg({ ok: false, text: "Dry rate needs a fuel price per gallon" });
    run(() => saveAircraftRates({ aircraftId: a.id, hourlyRateCents: r, billingBasis: basis, fuelBilling, fuelPriceCentsPerGal: fuelBilling === "dry" ? f : null }));
  }
  return (
    <form onSubmit={save} className="grid grid-cols-2 items-end gap-2 rounded-xl border border-line bg-panel p-3 sm:grid-cols-[6rem_1fr_1fr_1fr_1fr_auto]">
      <p className="col-span-2 font-mono text-base font-bold text-ink sm:col-span-1 sm:pb-2">{a.tail}</p>
      <div><label className={lbl} htmlFor={`r-${a.id}`}>Rate $/hr</label><input id={`r-${a.id}`} inputMode="decimal" className={field} value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Not set" /></div>
      <div><label className={lbl} htmlFor={`b-${a.id}`}>Bill on</label><select id={`b-${a.id}`} className={field} value={basis} onChange={(e) => setBasis(e.target.value as typeof basis)}><option value="hobbs">Hobbs</option><option value="tach">Tach</option></select></div>
      <div><label className={lbl} htmlFor={`f-${a.id}`}>Fuel</label><select id={`f-${a.id}`} className={field} value={fuelBilling} onChange={(e) => setFuelBilling(e.target.value as typeof fuelBilling)}><option value="wet">Wet (included)</option><option value="dry">Dry (+ fuel)</option></select></div>
      <div><label className={lbl} htmlFor={`fp-${a.id}`}>Fuel $/gal</label><input id={`fp-${a.id}`} inputMode="decimal" disabled={fuelBilling === "wet"} className={`${field} disabled:opacity-40`} value={fuelBilling === "wet" ? "" : fuelPrice} onChange={(e) => setFuelPrice(e.target.value)} placeholder={fuelBilling === "wet" ? "—" : "6.50"} /></div>
      <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
        <button type="submit" disabled={pending} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60">{pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />} Save</button>
        {msg && <span role="status" className={`text-xs ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}

function InstructorRateForm({ p }: { p: InstructorRateRow }) {
  const [flight, setFlight] = useState(dollars(p.flightRateCents));
  const [ground, setGround] = useState(dollars(p.groundRateCents));
  const { pending, msg, setMsg, run } = useSaver();
  function save(e: React.FormEvent) {
    e.preventDefault();
    const f = parseDollars(flight), g = parseDollars(ground);
    if (f === "invalid" || g === "invalid") return setMsg({ ok: false, text: "Use dollar amounts like 60" });
    run(() => saveInstructorRates({ personId: p.id, flightRateCents: f, groundRateCents: g }));
  }
  return (
    <form onSubmit={save} className="grid grid-cols-2 items-end gap-2 rounded-xl border border-line bg-panel p-3 sm:grid-cols-[1fr_8rem_8rem_auto]">
      <p className="col-span-2 font-semibold text-ink sm:col-span-1 sm:pb-2">{p.name}</p>
      <div><label className={lbl} htmlFor={`fl-${p.id}`}>Flight $/hr</label><input id={`fl-${p.id}`} inputMode="decimal" className={field} value={flight} onChange={(e) => setFlight(e.target.value)} placeholder="Not set" /></div>
      <div><label className={lbl} htmlFor={`gr-${p.id}`}>Ground $/hr</label><input id={`gr-${p.id}`} inputMode="decimal" className={field} value={ground} onChange={(e) => setGround(e.target.value)} placeholder="Same as flight" /></div>
      <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
        <button type="submit" disabled={pending} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60">{pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />} Save</button>
        {msg && <span role="status" className={`text-xs ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}

export default function BillingBoard({ data, payments, isAdmin, flash, replyTo = "", plan = null, allowAutopay = false }: { data: BillingOverview; payments: PaymentsStatus; isAdmin: boolean; flash?: "return" | "refresh"; replyTo?: string; allowAutopay?: boolean; plan?: { plan: PlanKey; aircraftCount: number } | null }) {
  const owing = data.students.filter((s) => s.balanceCents > 0).length;
  const noRates = data.aircraft.every((a) => !a.hourlyRateCents) && data.instructors.every((p) => !p.flightRateCents);
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-3 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-ink"><Wallet className="h-5 w-5 text-emerald-400" aria-hidden /> Billing</h1>
          <p className="text-sm text-ink-3">Flights are charged to student accounts automatically when they&apos;re checked in, using the rates below.</p>
        </div>
        {isAdmin && <ManageSubscriptionButton />}
        {data.ready && (
          <div className="rounded-xl border border-line bg-panel px-4 py-2 text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Owed to you</p>
            <p className="font-mono text-xl font-bold tabular-nums text-ink">{money(data.totalOwedCents)}</p>
            <p className="text-xs text-ink-3">{owing} student{owing === 1 ? "" : "s"} with a balance</p>
          </div>
        )}
      </header>
      {isAdmin && plan && <PlanCard plan={plan.plan} aircraftCount={plan.aircraftCount} />}

      {!data.ready && <p role="alert" className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm text-amber-200">Billing isn&apos;t switched on for this database yet. Run the billing SQL migration in Supabase, then reload this page.</p>}
      {data.ready && noRates && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm text-ink-2"><strong className="text-ink">Start here:</strong> set an hourly rate for each aircraft and instructor below. From then on, every check-in creates the charges for you.</p>}

      {data.ready && <OnlinePaymentsCard status={payments} isAdmin={isAdmin} flash={flash} />}
      {isAdmin && data.ready && <AutopaySettingCard allowed={allowAutopay} paymentsOn={payments.chargesEnabled} />}
      {isAdmin && <ReplyToCard email={replyTo} />}

      {data.unbilled.length > 0 && (
        <section aria-label="Flights not charged" className="rounded-xl border border-amber-400/40 bg-amber-400/5 p-4">
          <h2 className="flex items-center gap-2 text-sm font-bold text-amber-200"><AlertTriangle className="h-4 w-4" aria-hidden /> {data.unbilled.length} recent flight{data.unbilled.length === 1 ? "" : "s"} weren&apos;t charged</h2>
          <p className="mt-0.5 text-xs text-ink-3">Usually because no rate was set yet. Add a charge from the student&apos;s account.</p>
          <ul className="mt-2 space-y-1 text-sm">
            {data.unbilled.slice(0, 10).map((u) => (
              <li key={u.checkinId} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-ink-2"><span className="font-mono tabular-nums">{day(u.checkedInAtMs, data.timezone)}</span> · {u.studentName}{u.tail ? ` · ${u.tail}` : ""} · <span className="text-ink-3">{u.reason}</span></span>
                <Link href={`/receipt/${u.reservationId}`} className="text-xs font-semibold text-emerald-400 hover:underline">Flight details</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.ready && (
        <section aria-label="Student balances">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-2">Student accounts</h2>
          {data.students.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line bg-panel p-5 text-center text-sm text-ink-2">No students yet. Add them on the People page.</p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
              {data.students.map((s) => (
                <li key={s.id}>
                  <Link href={`/billing/students/${s.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/5">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-ink">{s.name}{!s.active && <span className="ml-2 text-xs font-normal text-ink-3">(inactive)</span>}</span>
                      <span className="block text-xs text-ink-3">{s.lastActivityMs ? `Last activity ${day(s.lastActivityMs, data.timezone)}` : "No activity yet"}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`font-mono font-bold tabular-nums ${s.balanceCents > 0 ? "text-amber-200" : s.balanceCents < 0 ? "text-emerald-300" : "text-ink-3"}`}>{s.balanceCents < 0 ? `${money(-s.balanceCents)} credit` : money(s.balanceCents)}</span>
                      <ChevronRight className="h-4 w-4 text-ink-3" aria-hidden />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section id="rates" aria-label="Aircraft rates" className="scroll-mt-16">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-2">Aircraft rates</h2>
        {data.aircraft.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-panel p-5 text-center text-sm text-ink-2">No aircraft yet. <Link href="/maintenance" className="font-semibold text-emerald-400 hover:underline">Add them on the Fleet page.</Link></p>
        ) : (
          <div className="space-y-2">{data.aircraft.map((a) => <AircraftRateForm key={a.id} a={a} />)}</div>
        )}
        <p className="mt-2 text-xs text-ink-3"><strong>Wet</strong>: fuel is included in the hourly rate. <strong>Dry</strong>: the check-in form asks for gallons added and charges them at your fuel price.</p>
      </section>

      <section aria-label="Instructor rates">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-2">Instructor rates</h2>
        {data.instructors.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-panel p-5 text-center text-sm text-ink-2">No instructors yet. <Link href="/team" className="font-semibold text-emerald-400 hover:underline">Add them on the People page.</Link></p>
        ) : (
          <div className="space-y-2">{data.instructors.map((p) => <InstructorRateForm key={p.id} p={p} />)}</div>
        )}
        <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-3"><Receipt className="h-3.5 w-3.5" aria-hidden /> Solo flights never include instructor time. Dual flights bill instructor time from the Hobbs unless minutes are typed at check-in.</p>
      </section>
    </main>
  );
}
