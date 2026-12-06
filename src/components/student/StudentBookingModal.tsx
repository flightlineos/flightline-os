"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { addDays, parseHHMM, todayInTz, zonedToUtcMs } from "@/lib/dispatch/time";
import { bookFlight } from "@/lib/flights/actions";
import { BookInput } from "@/lib/flights/schemas";
import { busyResources, DURATION_OPTIONS, estimateHours } from "@/lib/student/availability";
import type { MyFlightsData } from "@/lib/student/load";
import type { BookingPrefill } from "./AircraftAvailabilityBoard";

type FlightType = "dual" | "solo" | "ground" | "sim";
const TYPES: { value: FlightType; text: string }[] = [
  { value: "dual", text: "Dual" }, { value: "solo", text: "Solo" }, { value: "ground", text: "Ground" }, { value: "sim", text: "Sim" },
];
const field = "h-12 w-full rounded-lg border border-line bg-panel px-3 text-base text-ink";
const lbl = "mb-1 block text-sm font-medium text-ink-2";
const dur = (m: number) => (m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`);

export default function StudentBookingModal({
  data,
  prefill,
  onClose,
}: {
  data: MyFlightsData;
  prefill?: BookingPrefill | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const tz = data.timezone;
  const [type, setType] = useState<FlightType>("dual");
  const [date, setDate] = useState(() => prefill?.date || addDays(todayInTz(tz), 1));
  const [time, setTime] = useState(() => prefill?.time || "09:00");
  const [minutes, setMinutes] = useState<number>(120);
  const [aircraft, setAircraft] = useState(() => prefill?.aircraftId || "");
  const [cfi, setCfi] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const needsAircraft = type === "dual" || type === "solo";
  const needsCfi = type !== "solo";
  const t = parseHHMM(time);
  const startMs = t && date ? zonedToUtcMs(date, t.hh, t.mm, tz) : NaN;
  const endMs = startMs + minutes * 60_000;
  const busy = useMemo(() => (Number.isFinite(startMs) ? busyResources(data.busy, startMs, endMs) : { aircraft: new Set<string>(), cfis: new Set<string>() }), [data.busy, startMs, endMs]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!Number.isFinite(startMs)) return setErrors({ startTime: "Choose a date and time" });
    if (startMs < Date.now()) return setErrors({ startTime: "Choose a time in the future" });
    const parsed = BookInput.safeParse({
      flightType: type, aircraftId: needsAircraft ? aircraft || null : null, cfiId: needsCfi ? cfi || null : null, soloSupervision: false,
      startTime: new Date(startMs).toISOString(), endTime: new Date(endMs).toISOString(),
      estimatedTachHours: needsAircraft ? estimateHours(minutes) : null, notes: notes.trim() || null,
    });
    if (!parsed.success) {
      const fe = parsed.error.flatten().fieldErrors as Record<string, string[] | undefined>;
      return setErrors(Object.fromEntries(Object.entries(fe).filter(([, v]) => v?.length).map(([k, v]) => [k, v![0]])));
    }
    setErrors({});
    start(async () => {
      const res = await bookFlight(parsed.data);
      if (res.ok) { router.refresh(); onClose(); return; }
      setError(res.message);
      if (res.fieldErrors) setErrors(Object.fromEntries(Object.entries(res.fieldErrors).filter(([, v]) => v?.length).map(([k, v]) => [k, v![0]])));
    });
  }
  const err = (k: string) => (errors[k] ? <p role="alert" className="mt-1 text-sm text-red-300">{errors[k]}</p> : null);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 md:items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label="Book a flight" className="max-h-[92dvh] w-full overflow-y-auto rounded-t-xl border border-line bg-panel-2 p-4 shadow-2xl md:max-w-lg md:rounded-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink">Book a flight</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="inline-flex h-12 w-12 items-center justify-center rounded-lg hover:bg-white/5"><X aria-hidden className="h-5 w-5"/></button>
        </div>

        <fieldset className="mb-3">
          <legend className={lbl}>Type</legend>
          <div className="grid grid-cols-4 gap-2">
            {TYPES.map((o) => (
              <label key={o.value} className={`flex min-h-[48px] cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold ${type === o.value ? "border-emerald-500 bg-emerald-500 text-canvas" : "border-line bg-panel text-ink"}`}>
                <input type="radio" name="bookType" value={o.value} checked={type === o.value} onChange={() => { setType(o.value); setCfi(""); }} className="sr-only" />{o.text}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div><label htmlFor="bk-date" className={lbl}>Date</label><input id="bk-date" type="date" className={`${field} font-mono tabular-nums`} value={date} min={todayInTz(tz)} onChange={(e) => setDate(e.target.value)} /></div>
            <div><label htmlFor="bk-time" className={lbl}>Start</label><input id="bk-time" type="time" step={900} className={`${field} font-mono tabular-nums`} value={time} onChange={(e) => setTime(e.target.value)} /></div>
          </div>
          {err("startTime")}
          <div>
            <label htmlFor="bk-dur" className={lbl}>Length</label>
            <select id="bk-dur" className={field} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>{DURATION_OPTIONS.map((m) => <option key={m} value={m}>{dur(m)}</option>)}</select>
            {err("endTime")}
          </div>

          {needsAircraft && (
            <div>
              <label htmlFor="bk-ac" className={lbl}>Aircraft</label>
              <select id="bk-ac" className={field} value={aircraft} onChange={(e) => setAircraft(e.target.value)}>
                <option value="">Choose an aircraft…</option>
                {data.aircraft.map((a) => {
                  const isBusy = busy.aircraft.has(a.id);
                  return <option key={a.id} value={a.id} disabled={!a.available || isBusy}>{a.tail}{a.makeModel ? ` · ${a.makeModel}` : ""}{!a.available ? " (unavailable)" : isBusy ? " (busy then)" : ""}</option>;
                })}
              </select>
              {err("aircraftId")}
            </div>
          )}
          {needsCfi && (
            <div>
              <label htmlFor="bk-cfi" className={lbl}>Instructor</label>
              <select id="bk-cfi" className={field} value={cfi} onChange={(e) => setCfi(e.target.value)}>
                <option value="">Choose an instructor…</option>
                {data.cfis.filter((c) => c.active).map((c) => <option key={c.id} value={c.id} disabled={busy.cfis.has(c.id)}>{c.name}{busy.cfis.has(c.id) ? " (busy then)" : ""}</option>)}
              </select>
              {err("cfiId")}
            </div>
          )}
          <div>
            <label htmlFor="bk-notes" className={lbl}>Notes <span className="font-normal text-ink-3">(optional)</span></label>
            <textarea id="bk-notes" rows={2} maxLength={2000} className="w-full rounded-lg border border-line p-3 text-base" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

        {error && <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
        <p className="mt-3 text-xs text-ink-3">Weather is checked against your minimums as soon as you book. Your school can still hold a flight for weather.</p>
        <div className="mt-3 flex gap-2">
          <button type="submit" disabled={pending} className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-base font-bold text-canvas disabled:opacity-60">
            {pending && <Loader2 aria-hidden className="h-5 w-5 animate-spin"/>} Book flight
          </button>
          <button type="button" onClick={onClose} className="inline-flex min-h-[56px] items-center justify-center rounded-lg border border-line px-4 text-base font-semibold">Cancel</button>
        </div>
      </form>
    </div>
  );
}
