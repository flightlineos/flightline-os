"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, ClipboardCheck, Loader2, NotebookPen, Pause, Pencil, Play, ShieldAlert, X } from "lucide-react";
import DebriefForm from "@/components/training/DebriefForm";
import LessonNotes from "@/components/training/LessonNotes";
import FlightTimeForm from "@/components/training/FlightTimeForm";
import Link from "next/link";
import CheckInForm from "@/components/checkin/CheckInForm";
import type { CheckInTarget } from "@/lib/checkin/types";
import { TONE_STYLES, reservationTone } from "@/lib/dispatch/grid";
import { fmtTime } from "@/lib/dispatch/time";
import type { DispatchData, ReservationLite } from "@/lib/dispatch/types";
import { cancelFlight, releaseWeatherHold, triggerWeatherHold } from "@/lib/flights/actions";

type Props = {
  data: DispatchData;
  reservation: ReservationLite;
  onClose: () => void;
  onEdit: (r: ReservationLite) => void;
  /** Open straight into the check-in form (from the "Ready to check in" list). */
  startCheckIn?: boolean;
};

const btn = "inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-60";

const TYPE_LABEL: Record<ReservationLite["flightType"], string> = { dual: "Dual flight", solo: "Solo flight", ground: "Ground instruction", sim: "Simulator" };

export default function ReservationSheet({ data, reservation: r, onClose, onEdit, startCheckIn = false }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<null | "hold" | "cancel">(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(startCheckIn && r.status === "booked");
  const [debriefing, setDebriefing] = useState(false);
  const [loggingTime, setLoggingTime] = useState(false);
  // What was planned last time, kept after check-in (when the flight stops showing "Last time").
  const [planned] = useState(r.lastLesson?.nextUp ?? null);
  const hasCfi = !!r.cfiId;

  const tone = reservationTone(r);
  const style = TONE_STYLES[tone.tone];
  const tz = data.timezone;
  const isBooked = r.status === "booked";
  const canHold = isBooked && r.aircraftId !== null;
  const aircraft = r.aircraftId ? data.aircraft.find((a) => a.id === r.aircraftId) ?? null : null;
  const target: CheckInTarget | null = r.aircraftId && !aircraft ? null : {
    reservationId: r.id, flightType: r.flightType, studentName: r.studentName, cfiName: r.cfiName, tail: r.tail,
    aircraft: aircraft ? { id: aircraft.id, currentHobbs: aircraft.currentHobbs, currentTach: aircraft.currentTach } : null,
    startMs: r.startMs, endMs: r.endMs, estimatedTachHours: r.estimatedTachHours,
    pricing: {
      aircraft: aircraft ? { tail: aircraft.tail, hourlyRateCents: aircraft.hourlyRateCents, billingBasis: aircraft.billingBasis, fuelBilling: aircraft.fuelBilling, fuelPriceCentsPerGal: aircraft.fuelPriceCentsPerGal } : null,
      instructor: (() => { const c = r.cfiId ? data.cfis.find((p) => p.id === r.cfiId) : null; return c ? { name: c.name, flightRateCents: c.flightRateCents ?? null, groundRateCents: c.groundRateCents ?? null } : null; })(),
      canDiscount: data.viewerRole === "admin" || data.viewerRole === "dispatcher",
    },
  };

  function run(fn: () => Promise<{ ok: boolean; message?: string }>, after?: (res: { ok: boolean; [k: string]: unknown }) => void) {
    setError(null);
    setNote(null);
    start(async () => {
      const res = (await fn()) as { ok: boolean; message?: string; [k: string]: unknown };
      if (!res.ok) {
        setError(res.message ?? "Something went wrong.");
        return;
      }
      setConfirm(null);
      after?.(res);
      router.refresh();
    });
  }

  return (
    <aside role="dialog" aria-label="Reservation details" className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-xl border border-line bg-panel-2 p-4 shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[26rem] md:rounded-none md:rounded-l-xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">{TYPE_LABEL[r.flightType]}{r.status === "checked_in" ? " · checked in" : ""}</p>
          <h2 className="text-lg font-bold text-ink">{r.studentName}</h2>
          <p className="font-mono text-sm tabular-nums text-ink-2">{fmtTime(r.startMs, tz)} – {fmtTime(r.endMs, tz)}</p>
        </div>
        <button type="button" onClick={onClose} className="inline-flex h-12 w-12 items-center justify-center rounded-lg hover:bg-white/5" aria-label="Close"><X className="h-5 w-5" aria-hidden /></button>
      </div>

      <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-y-1 text-sm">
        {r.tail && (<><dt className="text-ink-3">Aircraft</dt><dd className="font-mono font-medium">{r.tail}</dd></>)}
        {r.cfiName && (<><dt className="text-ink-3">Instructor</dt><dd className="font-medium">{r.cfiName}{r.soloSupervision ? " (supervising)" : ""}</dd></>)}
        {r.icao && (<><dt className="text-ink-3">Departing</dt><dd className="font-mono font-medium">{r.icao}</dd></>)}
        {r.estimatedTachHours !== null && (<><dt className="text-ink-3">Est. Tach</dt><dd className="font-mono tabular-nums font-medium">{r.estimatedTachHours.toFixed(1)} h</dd></>)}
        {r.notes && (<><dt className="text-ink-3">Notes</dt><dd>{r.notes}</dd></>)}
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1 rounded px-2 py-1 font-mono text-xs font-bold uppercase ${style.chip}`}>
          {r.weatherHold && <Pause className="h-3 w-3" aria-hidden />} {tone.label}
        </span>
      </div>

      {r.soloAlert && isBooked && (
        <div role={r.soloAlert.block ? "alert" : "status"} className={`mt-3 flex items-start gap-2 rounded-lg border p-3 text-sm ${r.soloAlert.block ? "border-red-500/40 bg-red-500/10 text-red-200" : "border-amber-400/40 bg-amber-400/10 text-amber-100"}`}>
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>
            <span className="font-semibold">{r.soloAlert.block ? "Not current for solo: " : ""}{r.soloAlert.text}.</span>{" "}
            <Link href="/training" className="underline underline-offset-2">Open Training</Link>
          </p>
        </div>
      )}

      {isBooked && !checkingIn && r.lastLesson && <LessonNotes d={r.lastLesson} title="Last time" className="mt-3" />}

      {!isBooked && !hasCfi && r.aircraftId && !checkingIn && (
        <div className="mt-3">
          {loggingTime ? (
            <FlightTimeForm reservationId={r.id} solo initial={r.flightTime} onCancel={() => setLoggingTime(false)} onDone={() => { setLoggingTime(false); setNote("Solo time saved."); router.refresh(); }} />
          ) : (
            <button type="button" onClick={() => setLoggingTime(true)} className={`${btn} w-full border border-line bg-panel hover:bg-white/5`}>
              <NotebookPen className="h-4 w-4" aria-hidden /> {r.flightTime ? "Edit solo time" : "Log solo cross-country & landings"}
            </button>
          )}
        </div>
      )}

      {!isBooked && hasCfi && !checkingIn && (
        <div className="mt-3 space-y-2">
          {debriefing ? (
            <DebriefForm
              reservationId={r.id} studentName={r.studentName} initial={r.debrief} planned={r.debrief ? null : planned}
              flightType={r.flightType} initialTime={r.flightTime}
              onSkip={() => setDebriefing(false)}
              onDone={(sent) => { setDebriefing(false); setNote(sent ? `Lesson notes sent to ${r.studentName.split(/\s+/)[0]}.` : "Lesson notes saved."); router.refresh(); }}
            />
          ) : r.debrief ? (
            <>
              <LessonNotes d={r.debrief} title="Lesson notes" showMeta={false} />
              <button type="button" onClick={() => setDebriefing(true)} className={`${btn} w-full border border-line bg-panel hover:bg-white/5`}><Pencil className="h-4 w-4" aria-hidden /> Edit lesson notes</button>
            </>
          ) : (
            <button type="button" onClick={() => setDebriefing(true)} className={`${btn} min-h-[56px] w-full bg-sky-500 text-base font-bold text-canvas hover:bg-sky-400`}>
              <NotebookPen className="h-5 w-5" aria-hidden /> Add lesson notes (30 sec)
            </button>
          )}
        </div>
      )}

      {error && <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
      {note && <p role="status" className="mt-3 rounded-lg bg-panel-2 p-3 text-sm text-ink-2">{note}</p>}

      {checkingIn && target && (
        <div className="mt-4">
          <CheckInForm target={target} timezone={tz} mode="staff" onCancel={() => setCheckingIn(false)} onFinished={() => { setCheckingIn(false); router.refresh(); if (hasCfi) setDebriefing(true); else onClose(); }} />
        </div>
      )}

      {isBooked && !checkingIn && (
        <div className="mt-4 space-y-2">
          {target && (
            <button type="button" disabled={pending} onClick={() => setCheckingIn(true)} className={`${btn} min-h-[56px] w-full bg-emerald-600 text-base text-white hover:bg-emerald-500`}>
              <ClipboardCheck className="h-5 w-5" aria-hidden /> Check in
            </button>
          )}
          {canHold && !r.weatherHold && confirm !== "hold" && (
            <button type="button" disabled={pending} onClick={() => setConfirm("hold")} className={`${btn} w-full bg-amber-500 text-canvas hover:bg-amber-400`}>
              <Pause className="h-5 w-5" aria-hidden /> Trigger Weather Hold
            </button>
          )}
          {confirm === "hold" && (
            <div className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-3">
              <p className="text-sm text-amber-200">This sends the student{r.cfiName ? " and instructor" : ""} an email, plus a phone notification if they turned notifications on. It does not cancel the flight.</p>
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={pending} onClick={() => run(() => triggerWeatherHold({ reservationId: r.id }), (res) => { if (res.queued === false) setNote("A weather warning for this evaluation was already sent."); })} className={`${btn} flex-1 bg-amber-500 text-canvas`}>
                  {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Send weather hold
                </button>
                <button type="button" disabled={pending} onClick={() => setConfirm(null)} className={`${btn} border border-line bg-panel`}>Back</button>
              </div>
            </div>
          )}
          {canHold && r.weatherHold && (
            <button type="button" disabled={pending} onClick={() => run(() => releaseWeatherHold({ reservationId: r.id }))} className={`${btn} w-full border border-line bg-panel hover:bg-white/5`}>
              {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Play className="h-5 w-5" aria-hidden />} Release Weather Hold
            </button>
          )}

          <button type="button" disabled={pending} onClick={() => onEdit(r)} className={`${btn} w-full border border-line bg-panel hover:bg-white/5`}>
            <Pencil className="h-5 w-5" aria-hidden /> Edit reservation
          </button>

          {confirm !== "cancel" ? (
            <button type="button" disabled={pending} onClick={() => setConfirm("cancel")} className={`${btn} w-full text-red-300 hover:bg-red-500/10`}>
              <Ban className="h-5 w-5" aria-hidden /> Cancel flight
            </button>
          ) : (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3">
              <label htmlFor="cancel-reason" className="text-sm font-medium text-red-300">Reason (optional)</label>
              <input id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className="mt-1 h-12 w-full rounded-lg border border-red-500/30 bg-panel px-3 text-sm" />
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={pending} onClick={() => run(() => cancelFlight({ reservationId: r.id, reason: reason.trim() || undefined }), onClose)} className={`${btn} flex-1 bg-red-600 text-white`}>
                  {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Confirm cancel
                </button>
                <button type="button" disabled={pending} onClick={() => setConfirm(null)} className={`${btn} border border-line bg-panel`}>Back</button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
