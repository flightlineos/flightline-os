"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, CalendarPlus, ClipboardCheck, Loader2, Pause, X } from "lucide-react";
import CheckInForm from "@/components/checkin/CheckInForm";
import { TONE_STYLES, reservationTone } from "@/lib/dispatch/grid";
import { fmtTime } from "@/lib/dispatch/time";
import { cancelFlight } from "@/lib/flights/actions";
import type { MyFlight, MyFlightsData } from "@/lib/student/load";
import AircraftAvailabilityBoard, { type BookingPrefill } from "./AircraftAvailabilityBoard";
import StudentBookingModal from "./StudentBookingModal";

const TYPE: Record<MyFlight["flightType"], string> = { dual: "Dual flight", solo: "Solo flight", ground: "Ground instruction", sim: "Simulator" };
const dayLabel = (ms: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(ms);

function Card({ f, tz, nowMs, onCheckIn }: { f: MyFlight; tz: string; nowMs: number; onCheckIn: (f: MyFlight) => void }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tone = reservationTone({ status: f.status, aircraftId: f.hasAircraft ? "x" : null, weatherFlag: f.weatherFlag, weatherStatus: f.weatherStatus });
  const style = TONE_STYLES[tone.tone];
  const started = f.startMs <= nowMs;
  const over = f.endMs < nowMs;

  return (
    <li className="rounded-xl border border-line bg-panel p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">{TYPE[f.flightType]}</p>
      <p className="text-lg font-bold text-ink">{dayLabel(f.startMs, tz)}</p>
      <p className="font-mono text-base tabular-nums text-ink-2">{fmtTime(f.startMs, tz)} – {fmtTime(f.endMs, tz)}</p>
      <p className="text-sm text-ink-2">{f.tail ? <span className="font-mono">{f.tail}</span> : null}{f.tail && f.cfiName ? " · " : ""}{f.cfiName ?? (f.tail ? "" : "—")}</p>

      {f.status === "booked" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {f.hasAircraft && <span className={`rounded-md px-2 py-1 text-xs font-bold uppercase ${style.chip}`}>{tone.label}</span>}
          {f.weatherHold && <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2 py-1 text-xs font-bold text-canvas"><Pause className="h-3 w-3" aria-hidden /> WEATHER HOLD</span>}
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
      <AircraftAvailabilityBoard data={data} onSelectSlot={(slot) => openNewBooking(slot)} />

      <div className="flex items-center justify-between gap-2 pt-2">
        <h2 className="text-xl font-bold text-ink">My flights</h2>
        <button type="button" onClick={() => openNewBooking()} className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-canvas"><CalendarPlus className="h-5 w-5" aria-hidden /> Book a flight</button>
      </div>

      <section aria-label="Upcoming">
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Upcoming</h3>
        {data.upcoming.length === 0 ? <p className="rounded-lg bg-panel-2 p-4 text-ink-2">No upcoming flights. Tap an Open slot above or Book a flight to schedule one.</p> : (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">{data.upcoming.map((f) => <Card key={f.id} f={f} tz={data.timezone} nowMs={data.nowMs} onCheckIn={setCheckIn} />)}</ul>
        )}
      </section>

      {data.recent.length > 0 && (
        <section aria-label="Recent">
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Recently completed</h3>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">{data.recent.map((f) => <Card key={f.id} f={f} tz={data.timezone} nowMs={data.nowMs} onCheckIn={setCheckIn} />)}</ul>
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
