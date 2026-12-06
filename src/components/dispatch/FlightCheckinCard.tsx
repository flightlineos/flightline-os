"use client";

import React, { useState, useTransition } from "react";
import { submitFlightCheckinAction } from "@/lib/actions/checkin";
import type { FlightCheckinRecord } from "@/lib/flightline/checkin";

type FlightCheckinCardProps = {
  organizationId: string;
  defaultReservationId?: string;
  defaultTailNumber?: string;
  defaultHobbsStart?: number;
  defaultTachStart?: number;
  defaultNext100HourDueTach?: number;
  initialRecords?: FlightCheckinRecord[];
};

const BADGE_STYLES: Record<FlightCheckinRecord["maintenanceAlert"], string> = {
  OK: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  DUE_SOON: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  OVERDUE: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

export function FlightCheckinCard({
  organizationId,
  defaultReservationId = "res_local_01",
  defaultTailNumber = "N172SP",
  defaultHobbsStart = 1240.4,
  defaultTachStart = 918.2,
  defaultNext100HourDueTach = 925.0,
  initialRecords = [],
}: FlightCheckinCardProps) {
  const [reservationId, setReservationId] = useState(defaultReservationId);
  const [tailNumber, setTailNumber] = useState(defaultTailNumber);
  const [hobbsStart, setHobbsStart] = useState(String(defaultHobbsStart));
  const [hobbsEnd, setHobbsEnd] = useState(String((defaultHobbsStart + 1.4).toFixed(1)));
  const [tachStart, setTachStart] = useState(String(defaultTachStart));
  const [tachEnd, setTachEnd] = useState(String((defaultTachStart + 1.2).toFixed(1)));
  const [next100HourDueTach, setNext100HourDueTach] = useState(String(defaultNext100HourDueTach));
  const [squawkNotes, setSquawkNotes] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [records, setRecords] = useState<FlightCheckinRecord[]>(initialRecords);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    startTransition(async () => {
      const result = await submitFlightCheckinAction({
        organizationId,
        reservationId,
        tailNumber,
        hobbsStart: Number(hobbsStart),
        hobbsEnd: Number(hobbsEnd),
        tachStart: Number(tachStart),
        tachEnd: Number(tachEnd),
        next100HourDueTach: Number(next100HourDueTach),
        squawkNotes,
      });

      if (!result.ok) {
        setErrorMsg(result.message || "Failed to record flight check-in.");
        return;
      }

      setRecords((prev) => [result.record, ...prev]);
      const nextHobbs = Number((result.record.hobbsDelta + Number(hobbsStart)).toFixed(1));
      setHobbsStart(String(nextHobbs));
      setTachStart(String(result.record.tachEnd));
      setHobbsEnd(String((nextHobbs + 1.0).toFixed(1)));
      setTachEnd(String((result.record.tachEnd + 1.0).toFixed(1)));
      setSquawkNotes("");
    });
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 text-slate-100 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Post-Flight Hobbs / Tach Check-In</h2>
          <p className="text-xs text-slate-400">
            Logs flight time deltas, 100-hour inspection margin, and squawks.
          </p>
        </div>
        <span className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300">
          100-Hr Tracker
        </span>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1 text-xs text-slate-300">
          Tail Number
          <input
            type="text"
            value={tailNumber}
            onChange={(e) => setTailNumber(e.target.value)}
            required
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-slate-300">
          Reservation ID
          <input
            type="text"
            value={reservationId}
            onChange={(e) => setReservationId(e.target.value)}
            required
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-slate-300">
          Hobbs Start / End
          <div className="flex gap-1.5">
            <input
              type="number"
              step="0.1"
              value={hobbsStart}
              onChange={(e) => setHobbsStart(e.target.value)}
              required
              className="w-1/2 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
            />
            <input
              type="number"
              step="0.1"
              value={hobbsEnd}
              onChange={(e) => setHobbsEnd(e.target.value)}
              required
              className="w-1/2 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
            />
          </div>
        </label>

        <label className="flex flex-col gap-1 text-xs text-slate-300">
          Tach Start / End
          <div className="flex gap-1.5">
            <input
              type="number"
              step="0.1"
              value={tachStart}
              onChange={(e) => setTachStart(e.target.value)}
              required
              className="w-1/2 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
            />
            <input
              type="number"
              step="0.1"
              value={tachEnd}
              onChange={(e) => setTachEnd(e.target.value)}
              required
              className="w-1/2 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
            />
          </div>
        </label>

        <label className="flex flex-col gap-1 text-xs text-slate-300">
          Next 100-Hr Due (Tach)
          <input
            type="number"
            step="0.1"
            value={next100HourDueTach}
            onChange={(e) => setNext100HourDueTach(e.target.value)}
            required
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs text-slate-300 sm:col-span-2 lg:col-span-2">
          Squawk / Maintenance Notes (Optional)
          <input
            type="text"
            placeholder="e.g. Right nav light dim, oil at 6.5 qt"
            value={squawkNotes}
            onChange={(e) => setSquawkNotes(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </label>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={isPending}
            className="w-full rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {isPending ? "Saving..." : "Complete Check-In"}
          </button>
        </div>
      </form>

      {errorMsg && (
        <p className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {errorMsg}
        </p>
      )}

      {records.length > 0 && (
        <div className="mt-5 space-y-2 border-t border-slate-800 pt-4">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Recent Check-Ins
          </div>
          {records.slice(0, 5).map((rec) => (
            <div
              key={rec.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="font-semibold text-white">{rec.tailNumber}</span>
                <span className="text-slate-300">
                  Hobbs +{rec.hobbsDelta.toFixed(1)} · Tach +{rec.tachDelta.toFixed(1)}
                </span>
                <span className="text-slate-400">
                  ({rec.hoursUntil100Hr.toFixed(1)} hrs to 100-hr)
                </span>
              </div>
              <div className="flex items-center gap-2">
                {rec.squawkNotes && (
                  <span className="max-w-xs truncate text-amber-200/90">Squawk: {rec.squawkNotes}</span>
                )}
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${BADGE_STYLES[rec.maintenanceAlert]}`}
                >
                  {rec.maintenanceAlert}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
