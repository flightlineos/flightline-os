"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, ClipboardCheck, Loader2, Pause, Pencil, Play, TriangleAlert, X } from "lucide-react";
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
};

const btn = "inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-60";

const TYPE_LABEL: Record<ReservationLite["flightType"], string> = { dual: "Dual flight", solo: "Solo flight", ground: "Ground instruction", sim: "Simulator" };

export default function ReservationSheet({ data, reservation: r, onClose, onEdit }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<null | "hold" | "cancel">(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);

  const tone = reservationTone(r);
  const style = TONE_STYLES[tone.tone];
  const tz = data.timezone;
  const isBooked = r.status === "booked";
  const hasWeather = r.aircraftId !== null;
  const canHold = isBooked && hasWeather;
  const aircraft = r.aircraftId ? data.aircraft.find((a) => a.id === r.aircraftId) ?? null : null;
  const target: CheckInTarget | null = r.aircraftId && !aircraft ? null : {
    reservationId: r.id, flightType: r.flightType, studentName: r.studentName, cfiName: r.cfiName, tail: r.tail,
    aircraft: aircraft ? { id: aircraft.id, currentHobbs: aircraft.currentHobbs, currentTach: aircraft.currentTach } : null,
    startMs: r.startMs, endMs: r.endMs, estimatedTachHours: r.estimatedTachHours,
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

      <section aria-label="Weather" className="mt-4 rounded-lg border border-line p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded px-2 py-1 font-mono text-xs font-bold uppercase ${style.chip}`}>{tone.label}</span>
          {r.weatherHold && <span className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2 py-1 font-mono text-xs font-bold text-canvas"><Pause className="h-3 w-3" aria-hidden /> WEATHER HOLD</span>}
        </div>

        {r.weatherReasons.length > 0 ? (
          <ul className="mt-2 space-y-1.5 text-sm">
            {r.weatherReasons.map((w, i) => (
              <li key={i} className="flex items-start gap-2">
                <TriangleAlert className={`mt-0.5 h-4 w-4 shrink-0 ${w.severity === "red" ? "text-red-400" : "text-amber-300"}`} aria-hidden />
                <span><span className="font-semibold">{w.severity === "red" ? "Exceeds" : "Marginal"}</span> · <span className="font-mono tabular-nums">{w.text}</span> <span className="text-ink-3">({w.label})</span></span>
              </li>
            ))}
          </ul>
        ) : hasWeather && (r.weatherStatus === "evaluated" || r.weatherStatus === "partial") ? (
          <p className="mt-2 text-sm text-ink-2">No limits exceeded in the forecast periods checked.</p>
        ) : null}

        {r.weatherNotes.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-ink-2">{r.weatherNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        {hasWeather && r.weatherStatus === null && <p className="mt-2 text-xs text-ink-2">Not evaluated yet. It will update automatically.</p>}
        {r.weatherStale && <p className="mt-2 text-xs font-medium text-amber-300">Based on cached FAA data (the FAA service was unreachable).</p>}
        {r.weatherEvaluatedAt && <p className="mt-2 font-mono text-xs tabular-nums text-ink-3">Evaluated {fmtTime(Date.parse(r.weatherEvaluatedAt), tz)}</p>}
      </section>

      {error && <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
      {note && <p role="status" className="mt-3 rounded-lg bg-panel-2 p-3 text-sm text-ink-2">{note}</p>}

      {checkingIn && target && (
        <div className="mt-4">
          <CheckInForm target={target} timezone={tz} mode="staff" onCancel={() => setCheckingIn(false)} onFinished={() => { setCheckingIn(false); router.refresh(); onClose(); }} />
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
              <p className="text-sm text-amber-200">This notifies the student{r.cfiName ? " and instructor" : ""} through GoHighLevel. It does not cancel the flight.</p>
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
