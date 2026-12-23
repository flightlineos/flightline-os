"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { savePriorTime } from "@/lib/training/progress-actions";
import type { PriorTime } from "@/lib/training/progress";

const HOURS: { key: keyof PriorTime; label: string }[] = [
  { key: "total", label: "Total" }, { key: "dual", label: "Dual received" }, { key: "solo", label: "Solo" },
  { key: "xcDual", label: "Dual cross-country" }, { key: "nightDual", label: "Dual night" }, { key: "instrument", label: "Instrument training" },
  { key: "soloXc", label: "Solo cross-country" },
];
const COUNTS: { key: keyof PriorTime; label: string }[] = [{ key: "nightLandings", label: "Night full-stop landings" }, { key: "toweredLandings", label: "Solo towered landings" }];
const field = "h-11 w-full rounded-lg border border-line bg-panel px-2 font-mono text-base text-ink";

/** Hours a student logged before Flightline, so their progress starts in the right place. */
export default function PriorTimeForm({ studentId, studentName, initial, onDone }: { studentId: string; studentName: string; initial: PriorTime; onDone: () => void }) {
  const router = useRouter();
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries([...HOURS, ...COUNTS].map(({ key }) => [key, initial[key] ? String(initial[key]) : ""])));
  const [nightXc, setNightXc] = useState(initial.nightXc100);
  const [longXc, setLongXc] = useState(initial.longSoloXc);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const out: Record<string, number | boolean> = {};
    for (const { key, label } of HOURS) {
      const s = (v[key] ?? "").trim();
      if (s && !/^\d{1,4}(\.\d)?$/.test(s)) return setError(`${label}: enter hours like 12.4`);
      out[key] = s ? Number(s) : 0;
    }
    for (const { key, label } of COUNTS) {
      const s = (v[key] ?? "").trim();
      if (s && !/^\d{1,3}$/.test(s)) return setError(`${label}: enter a whole number`);
      out[key] = s ? Number(s) : 0;
    }
    setError(null);
    start(async () => {
      const res = await savePriorTime({ studentId, ...out, nightXc100: nightXc, longSoloXc: longXc });
      if (!res.ok) return setError(res.fieldErrors ? Object.values(res.fieldErrors).flat()[0] ?? res.message : res.message);
      router.refresh();
      onDone();
    });
  }

  return (
    <form onSubmit={submit} aria-label={`Hours before Flightline for ${studentName}`} className="space-y-3 rounded-xl border border-line bg-panel-2 p-3">
      <div>
        <h3 className="text-sm font-bold text-ink">Hours before Flightline</h3>
        <p className="text-xs text-ink-3">From the student&apos;s logbook: time flown elsewhere, or before your school started using Flightline. Don&apos;t include flights checked in here.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[...HOURS, ...COUNTS].map(({ key, label }) => (
          <div key={key}>
            <label htmlFor={`prior-${key}-${studentId}`} className="mb-1 block text-xs font-medium text-ink-2">{label}</label>
            <input id={`prior-${key}-${studentId}`} inputMode={COUNTS.some((c) => c.key === key) ? "numeric" : "decimal"} placeholder="0" value={v[key] ?? ""} onChange={(e) => setV((cur) => ({ ...cur, [key]: e.target.value }))} className={field} />
          </div>
        ))}
      </div>
      <label className="flex min-h-[36px] items-center gap-2 text-sm text-ink"><input type="checkbox" className="h-5 w-5 accent-emerald-500" checked={nightXc} onChange={(e) => setNightXc(e.target.checked)} /> Night cross-country over 100 nm done</label>
      <label className="flex min-h-[36px] items-center gap-2 text-sm text-ink"><input type="checkbox" className="h-5 w-5 accent-emerald-500" checked={longXc} onChange={(e) => setLongXc(e.target.checked)} /> Long solo cross-country done</label>
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-bold text-canvas disabled:opacity-60">{pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Save</button>
        <button type="button" onClick={onDone} className="min-h-[44px] rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink">Cancel</button>
      </div>
    </form>
  );
}
