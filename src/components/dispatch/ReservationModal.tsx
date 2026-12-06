"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { localParts, parseHHMM, zonedToUtcMs } from "@/lib/dispatch/time";
import type { DispatchData, ReservationLite } from "@/lib/dispatch/types";
import { bookFlight, updateFlight } from "@/lib/flights/actions";
import { BookInput, UpdateInput } from "@/lib/flights/schemas";

export type ModalState =
  | { mode: "new"; prefill?: { kind: "aircraft" | "cfi"; id: string; startMs: number } }
  | { mode: "edit"; reservation: ReservationLite };

type FlightType = ReservationLite["flightType"];
type Errors = Record<string, string>;

const field = "h-12 w-full rounded-lg border border-line bg-panel px-3 text-base text-ink disabled:bg-canvas";
const label = "mb-1 block text-sm font-medium text-ink-2";
const TYPES: { value: FlightType; text: string }[] = [
  { value: "dual", text: "Dual" }, { value: "solo", text: "Solo" }, { value: "ground", text: "Ground" }, { value: "sim", text: "Sim" },
];

const addMinutes = (hhmm: string, mins: number): string => {
  const t = parseHHMM(hhmm);
  if (!t) return hhmm;
  const total = Math.min(23 * 60 + 59, Math.max(0, t.hh * 60 + t.mm + mins));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};
const minutesBetween = (a: string, b: string): number | null => {
  const x = parseHHMM(a), y = parseHHMM(b);
  return x && y ? y.hh * 60 + y.mm - (x.hh * 60 + x.mm) : null;
};
const firstErrors = (fe: Record<string, string[] | undefined>): Errors => Object.fromEntries(Object.entries(fe).filter(([, v]) => v?.length).map(([k, v]) => [k, v![0]]));

export default function ReservationModal({ data, state, onClose }: { data: DispatchData; state: ModalState; onClose: () => void }) {
  const router = useRouter();
  const tz = data.timezone;
  const editing = state.mode === "edit" ? state.reservation : null;
  const prefill = state.mode === "new" ? state.prefill : undefined;

  const init = useMemo(() => {
    if (editing) {
      const s = localParts(editing.startMs, tz), e = localParts(editing.endMs, tz);
      return { type: editing.flightType, date: s.date, start: s.time, end: e.time, student: editing.studentId, aircraft: editing.aircraftId ?? "", cfi: editing.cfiId ?? "", supervised: editing.soloSupervision, airport: editing.departureAirportId ?? "", est: editing.estimatedTachHours?.toString() ?? "", notes: editing.notes ?? "" };
    }
    const startMs = prefill?.startMs ?? data.gridStartMs + 3 * 3_600_000;
    const s = localParts(startMs, tz);
    return { type: "dual" as FlightType, date: s.date, start: s.time, end: addMinutes(s.time, 120), student: "", aircraft: prefill?.kind === "aircraft" ? prefill.id : "", cfi: prefill?.kind === "cfi" ? prefill.id : "", supervised: false, airport: data.airports.find((a) => a.isHome)?.id ?? "", est: "", notes: "" };
  }, [editing, prefill, tz, data.gridStartMs, data.airports]);

  const [type, setType] = useState<FlightType>(init.type);
  const [date, setDate] = useState(init.date);
  const [start, setStart] = useState(init.start);
  const [end, setEnd] = useState(init.end);
  const [student, setStudent] = useState(init.student);
  const [aircraft, setAircraft] = useState(init.aircraft);
  const [cfi, setCfi] = useState(init.cfi);
  const [supervised, setSupervised] = useState(init.supervised);
  const [airport, setAirport] = useState(init.airport);
  const [est, setEst] = useState(init.est);
  const [estTouched, setEstTouched] = useState(!!init.est);
  const [notes, setNotes] = useState(init.notes);
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const first = useRef<HTMLSelectElement>(null);

  const needsAircraft = type === "dual" || type === "solo";
  const needsCfi = type === "dual" || type === "ground" || type === "sim" || (type === "solo" && supervised);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const duration = minutesBetween(start, end);
  const defaultEst = duration && duration > 0 ? (Math.round((duration / 60) * 10) / 10).toString() : "";
  const estValue = estTouched ? est : defaultEst;

  function onStartChange(v: string) {
    const d = minutesBetween(start, end);
    setStart(v);
    if (d && d > 0) setEnd(addMinutes(v, d)); // keep the duration when the start moves
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const s = parseHHMM(start), en = parseHHMM(end);
    if (!s || !en || !date) return setErrors({ startTime: "Enter a valid date and times" });
    const startTime = new Date(zonedToUtcMs(date, s.hh, s.mm, tz)).toISOString();
    const endTime = new Date(zonedToUtcMs(date, en.hh, en.mm, tz)).toISOString();
    const tach = estValue === "" ? null : Number(estValue);

    const common = {
      startTime, endTime,
      departureAirportId: airport || null,
      estimatedTachHours: needsAircraft ? tach : null,
      notes: notes.trim() || null,
    };

    if (editing) {
      const parsed = UpdateInput.safeParse({
        reservationId: editing.id, startTime, endTime,
        aircraftId: needsAircraft ? aircraft || undefined : undefined,
        cfiId: needsCfi ? cfi || null : null,
        departureAirportId: common.departureAirportId,
        estimatedTachHours: needsAircraft && tach !== null ? tach : undefined,
        notes: common.notes,
      });
      if (!parsed.success) return setErrors(firstErrors(parsed.error.flatten().fieldErrors));
      setErrors({});
      startTransition(async () => {
        const res = await updateFlight(parsed.data);
        if (res.ok) { router.refresh(); onClose(); return; }
        setServerError(res.message);
        setErrors(firstErrors(res.fieldErrors ?? {}));
      });
      return;
    }

    const parsed = BookInput.safeParse({
      flightType: type, studentId: student || undefined,
      aircraftId: needsAircraft ? aircraft || null : null,
      cfiId: needsCfi ? cfi || null : null,
      soloSupervision: type === "solo" ? supervised : false,
      ...common,
    });
    const fe = parsed.success ? {} : firstErrors(parsed.error.flatten().fieldErrors);
    if (!student) fe.studentId = "Choose a student";
    if (!parsed.success || !student) return setErrors(fe);
    setErrors({});
    startTransition(async () => {
      const res = await bookFlight(parsed.data);
      if (res.ok) { router.refresh(); onClose(); return; }
      setServerError(res.message);
      setErrors(firstErrors(res.fieldErrors ?? {}));
    });
  }

  const err = (k: string) => (errors[k] ? <p role="alert" className="mt-1 text-sm text-red-300">{errors[k]}</p> : null);
  const students = data.students.filter((s) => s.active || s.id === student);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 md:items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={editing ? "Edit reservation" : "New reservation"} className="max-h-[92dvh] w-full overflow-y-auto rounded-t-xl border border-line bg-panel-2 p-4 shadow-2xl md:max-w-lg md:rounded-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink">{editing ? "Edit reservation" : "New reservation"}</h2>
          <button type="button" onClick={onClose} className="inline-flex h-12 w-12 items-center justify-center rounded-lg hover:bg-white/5" aria-label="Close"><X className="h-5 w-5" aria-hidden /></button>
        </div>

        <fieldset disabled={!!editing} className="mb-3">
          <legend className={label}>Type{editing ? " (cancel and rebook to change)" : ""}</legend>
          <div className="grid grid-cols-4 gap-2">
            {TYPES.map((t) => (
              <label key={t.value} className={`flex min-h-[48px] cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold ${type === t.value ? "border-emerald-500 bg-emerald-500 text-canvas" : "border-line bg-panel text-ink"}`}>
                <input type="radio" name="flightType" value={t.value} checked={type === t.value} onChange={() => setType(t.value)} className="sr-only" />
                {t.text}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-3">
          <div>
            <label htmlFor="res-student" className={label}>Student</label>
            <select id="res-student" ref={first} className={field} value={student} onChange={(e) => setStudent(e.target.value)} disabled={!!editing}>
              <option value="">Choose a student…</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {err("studentId")}
          </div>

          {needsAircraft && (
            <div>
              <label htmlFor="res-aircraft" className={label}>Aircraft</label>
              <select id="res-aircraft" className={field} value={aircraft} onChange={(e) => setAircraft(e.target.value)}>
                <option value="">Choose an aircraft…</option>
                {data.aircraft.map((a) => <option key={a.id} value={a.id} disabled={a.status !== "available" && a.id !== aircraft}>{a.tail}{a.makeModel ? ` · ${a.makeModel}` : ""}{a.status !== "available" ? ` (${a.status})` : ""}</option>)}
              </select>
              {err("aircraftId")}
            </div>
          )}

          {type === "solo" && (
            <label className="flex min-h-[48px] items-center gap-3 text-sm font-medium text-ink">
              <input type="checkbox" className="h-6 w-6" checked={supervised} onChange={(e) => setSupervised(e.target.checked)} disabled={!!editing} />
              Instructor supervising this solo
            </label>
          )}

          {needsCfi && (
            <div>
              <label htmlFor="res-cfi" className={label}>Instructor</label>
              <select id="res-cfi" className={field} value={cfi} onChange={(e) => setCfi(e.target.value)}>
                <option value="">Choose an instructor…</option>
                {data.cfis.filter((c) => c.active || c.id === cfi).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {err("cfiId")}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-3 sm:col-span-1">
              <label htmlFor="res-date" className={label}>Date</label>
              <input id="res-date" type="date" className={`${field} font-mono tabular-nums`} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div>
              <label htmlFor="res-start" className={label}>Start</label>
              <input id="res-start" type="time" step={900} className={`${field} font-mono tabular-nums`} value={start} onChange={(e) => onStartChange(e.target.value)} />
            </div>
            <div>
              <label htmlFor="res-end" className={label}>End</label>
              <input id="res-end" type="time" step={900} className={`${field} font-mono tabular-nums`} value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>
          {err("startTime")}{err("endTime")}

          {needsAircraft && (
            <div>
              <label htmlFor="res-est" className={label}>Estimated Tach hours</label>
              <input id="res-est" inputMode="decimal" className={`${field} font-mono tabular-nums`} value={estValue} onChange={(e) => { setEst(e.target.value); setEstTouched(true); }} />
              <p className="mt-1 text-xs text-ink-3">Checked against the aircraft&apos;s remaining time to its 100-hour inspection.</p>
              {err("estimatedTachHours")}
            </div>
          )}

          {needsAircraft && data.airports.length > 0 && (
            <div>
              <label htmlFor="res-airport" className={label}>Departure airport</label>
              <select id="res-airport" className={field} value={airport} onChange={(e) => setAirport(e.target.value)}>
                <option value="">Home airport</option>
                {data.airports.map((a) => <option key={a.id} value={a.id}>{a.icao}</option>)}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="res-notes" className={label}>Notes</label>
            <textarea id="res-notes" rows={2} maxLength={2000} className="w-full rounded-lg border border-line p-3 text-base" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

        {serverError && <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{serverError}</p>}

        <div className="mt-4 flex gap-2">
          <button type="submit" disabled={pending} className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-base font-semibold text-canvas disabled:opacity-60">
            {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} {editing ? "Save changes" : "Book flight"}
          </button>
          <button type="button" onClick={onClose} className="inline-flex min-h-[48px] items-center justify-center rounded-lg border border-line px-4 text-base font-semibold">Cancel</button>
        </div>
      </form>
    </div>
  );
}
