"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, CalendarPlus, ChevronDown, ClipboardCheck, Loader2, Pause, Plane, X } from "lucide-react";
import CheckInForm from "@/components/checkin/CheckInForm";
import { fmtTime } from "@/lib/dispatch/time";
import { cancelFlight } from "@/lib/flights/actions";
import type { MyFlight, MyFlightsData } from "@/lib/student/load";
import AircraftAvailabilityBoard, { type BookingPrefill } from "./AircraftAvailabilityBoard";
import StudentBookingModal from "./StudentBookingModal";

const TYPE: Record<MyFlight["flightType"], string> = { dual: "Dual flight", solo: "Solo flight", ground: "Ground instruction", sim: "Simulator" };
const dayLabel = (ms: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(ms);
const dayKey = (ms: number, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
const UPCOMING_SHOWN = 3;
const RECENT_SHOWN = 2;

/** "In progress", "Starts in 40 min", or nothing (the time is on the card). */
function todayStatus(f: MyFlight, nowMs: number): string | null {
  if (f.startMs <= nowMs && f.endMs >= nowMs) return "In progress";
  const mins = Math.round((f.startMs - nowMs) / 60_000);
  if (mins > 0 && mins < 120) return `Starts in ${mins} min`;
  return null;
}

function ShowAll({ hidden, open, onToggle }: { hidden: number; open: boolean; onToggle: () => void }) {
  if (hidden <= 0) return null;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-emerald-300 hover:text-emerald-200">
      {open ? "Show fewer" : `Show all (${hidden} more)`}
      <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
    </button>
  );
}

function Card({ f, tz, nowMs, onCheckIn, today = false }: { f: MyFlight; tz: string; nowMs: number; onCheckIn: (f: MyFlight) => void; today?: boolean }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const started = f.startMs <= nowMs;
  const over = f.endMs < nowMs;

  return (
    <li className={today ? "rounded-2xl border-2 border-emerald-500/60 bg-emerald-500/[0.07] p-4 shadow-lg shadow-emerald-500/10" : "rounded-xl border border-line bg-panel p-4"}>
      {today ? (
        <p className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-3">
          <span className="rounded-md bg-emerald-500 px-2 py-0.5 font-bold text-canvas">Today</span>
          {TYPE[f.flightType]}
          {todayStatus(f, nowMs) && <span className="normal-case tracking-normal text-emerald-300">· {todayStatus(f, nowMs)}</span>}
        </p>
      ) : (
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">{TYPE[f.flightType]}</p>
      )}
      {!today && <p className="text-lg font-bold text-ink">{dayLabel(f.startMs, tz)}</p>}
      <p className={`font-mono tabular-nums ${today ? "mt-1 text-2xl font-bold text-ink" : "text-base text-ink-2"}`}>{fmtTime(f.startMs, tz)} – {fmtTime(f.endMs, tz)}</p>
      <p className="text-sm text-ink-2">{f.tail ? <span className="font-mono">{f.tail}</span> : null}{f.tail && f.cfiName ? " · " : ""}{f.cfiName ?? (f.tail ? "" : "—")}</p>

      {f.status === "booked" && f.weatherHold && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-400 px-2 py-1 text-xs font-bold text-canvas"><Pause className="h-3 w-3" aria-hidden /> WEATHER HOLD</span>
        </div>
      )}
      {f.weatherHold && f.status === "booked" && <p className="mt-1 text-sm text-ink-2">Your school flagged this flight for weather. Watch for their message before you head out.</p>}

      {f.status === "booked" && f.target && (
        started
          ? <button type="button" onClick={() => onCheckIn(f)} className="mt-3 inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 text-base font-bold text-white"><ClipboardCheck className="h-5 w-5" aria-hidden /> {over ? "Check in your flight" : "Check in"}</button>
          : <p className="mt-3 text-sm text-ink-3">Check-in opens at your start time.</p>
      )}
      {f.status === "booked" && !f.target && over && <p className="mt-3 text-sm text-ink-3">Your instructor will check this session in.</p>}

      {f.status === "booked" && !started && (
        confirm ? (
          <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3">
            <p className="text-sm text-red-300">Cancel this reservation?</p>
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={pending} onClick={() => start(async () => { const r = await cancelFlight({ reservationId: f.id }); if (!r.ok) setError(r.message); else router.refresh(); })} className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white">
                {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Yes, cancel
              </button>
              <button type="button" disabled={pending} onClick={() => setConfirm(false)} className="inline-flex min-h-[48px] items-center justify-center rounded-lg border border-line bg-panel px-4 text-sm font-semibold">Keep it</button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirm(true)} className="mt-2 inline-flex min-h-[48px] items-center gap-2 rounded-lg px-3 text-sm font-semibold text-red-300 hover:bg-red-500/10"><Ban className="h-4 w-4" aria-hidden /> Cancel</button>
        )
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
    </li>
  );
}

export default function MyFlightsClient({ data }: { data: MyFlightsData }) {
  const router = useRouter();
  const [booking, setBooking] = useState(false);
  const [prefill, setPrefill] = useState<BookingPrefill | null>(null);
  const [checkIn, setCheckIn] = useState<MyFlight | null>(null);
  const [allUpcoming, setAllUpcoming] = useState(false);
  const [allRecent, setAllRecent] = useState(false);
  const todayKey = dayKey(data.nowMs, data.timezone);
  const today = data.upcoming.filter((f) => dayKey(f.startMs, data.timezone) === todayKey);
  const later = data.upcoming.filter((f) => dayKey(f.startMs, data.timezone) !== todayKey);
  const shownLater = allUpcoming ? later : later.slice(0, UPCOMING_SHOWN);
  const shownRecent = allRecent ? data.recent : data.recent.slice(0, RECENT_SHOWN);

  useEffect(() => {
    if (checkIn || booking) return;
    const id = setInterval(() => router.refresh(), 60_000);
    return () => clearInterval(id);
  }, [checkIn, booking, router]);

  function openNewBooking(slot?: BookingPrefill) {
    setPrefill(slot ?? null);
    setBooking(true);
  }

  return (
    <main className="mx-auto max-w-xl space-y-4 p-3">
      {today.length > 0 && (
        <section aria-label="Today">
          <h2 className="mb-2 flex items-center gap-2 text-xl font-bold text-ink"><Plane className="h-5 w-5 text-emerald-400" aria-hidden /> {today.length > 1 ? "Your flights today" : "Your flight today"}</h2>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">{today.map((f) => <Card key={f.id} f={f} tz={data.timezone} nowMs={data.nowMs} onCheckIn={setCheckIn} today />)}</ul>
        </section>
      )}

      <AircraftAvailabilityBoard data={data} onSelectSlot={(slot) => openNewBooking(slot)} />

      <div className="flex items-center justify-between gap-2 pt-2">
        <h2 className="text-xl font-bold text-ink">My flights</h2>
        <button type="button" onClick={() => openNewBooking()} className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-canvas"><CalendarPlus className="h-5 w-5" aria-hidden /> Book a flight</button>
      </div>

      <section aria-label="Upcoming">
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">{today.length ? "Coming up" : "Upcoming"}</h3>
        {later.length === 0 ? <p className="rounded-lg bg-panel-2 p-4 text-ink-2">{today.length ? "Nothing booked after today." : "No upcoming flights."} Tap an Open slot above or Book a flight to schedule one.</p> : (
          <>
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">{shownLater.map((f) => <Card key={f.id} f={f} tz={data.timezone} nowMs={data.nowMs} onCheckIn={setCheckIn} />)}</ul>
            <ShowAll hidden={later.length - UPCOMING_SHOWN} open={allUpcoming} onToggle={() => setAllUpcoming((v) => !v)} />
          </>
        )}
      </section>

      {data.recent.length > 0 && (
        <section aria-label="Recent">
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Recently completed</h3>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">{shownRecent.map((f) => <Card key={f.id} f={f} tz={data.timezone} nowMs={data.nowMs} onCheckIn={setCheckIn} />)}</ul>
          <ShowAll hidden={data.recent.length - RECENT_SHOWN} open={allRecent} onToggle={() => setAllRecent((v) => !v)} />
        </section>
      )}

      {booking && (
        <StudentBookingModal
          data={data}
          prefill={prefill}
          onClose={() => {
            setBooking(false);
            setPrefill(null);
          }}
        />
      )}
      {checkIn?.target && (
        <div role="dialog" aria-modal="true" aria-label="Check in" className="fixed inset-0 z-50 overflow-y-auto bg-canvas p-3">
          <div className="mx-auto max-w-xl">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-lg font-bold">Check in your solo flight</h2>
              <button type="button" onClick={() => setCheckIn(null)} aria-label="Close" className="inline-flex h-12 w-12 items-center justify-center rounded-lg hover:bg-white/5"><X className="h-5 w-5" aria-hidden /></button>
            </div>
            <CheckInForm target={checkIn.target} timezone={data.timezone} mode="student" onCancel={() => setCheckIn(null)} onFinished={() => { setCheckIn(null); router.refresh(); }} />
          </div>
        </div>
      )}
    </main>
  );
}
