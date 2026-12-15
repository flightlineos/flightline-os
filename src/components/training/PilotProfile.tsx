"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { saveTrainingProfile } from "@/lib/training/progress-actions";
import { CERTIFICATES, TRAINING_GOALS, type CertificateKey, type TrainingGoal } from "@/lib/training/progress";

/** "Training for" (drives the progress bars) and certificates already held. */
export default function PilotProfile({ studentId, goal, certificates }: { studentId: string; goal: TrainingGoal; certificates: CertificateKey[] }) {
  const router = useRouter();
  const [g, setG] = useState<TrainingGoal>(goal);
  const [certs, setCerts] = useState<CertificateKey[]>(certificates);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const dirty = g !== goal || certs.length !== certificates.length || certs.some((c) => !certificates.includes(c));
  const toggle = (k: CertificateKey) => { setSaved(false); setCerts((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k])); };

  function save() {
    setError(null);
    start(async () => {
      const res = await saveTrainingProfile({ studentId, goal: g, certificates: certs });
      if (!res.ok) return setError(res.message);
      setSaved(true);
      router.refresh();
    });
  }

  return (
    <div className="space-y-2 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`goal-${studentId}`} className="text-sm font-medium text-ink-2">Training for</label>
        <select id={`goal-${studentId}`} value={g} onChange={(e) => { setSaved(false); setG(e.target.value as TrainingGoal); }} className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-panel px-2 text-sm text-ink">
          {TRAINING_GOALS.map((t) => <option key={t.goal} value={t.goal}>{t.label}</option>)}
        </select>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-ink-2">Certificates held</legend>
        <div className="flex flex-wrap gap-1.5">
          {CERTIFICATES.map((c) => (
            <button key={c.key} type="button" aria-pressed={certs.includes(c.key)} onClick={() => toggle(c.key)} className={`min-h-[36px] rounded-full border px-3 text-sm font-medium ${certs.includes(c.key) ? "border-emerald-500 bg-emerald-500 text-canvas" : "border-line bg-panel-2 text-ink hover:border-ink-3"}`}>{c.label}</button>
          ))}
        </div>
        <p className="mt-1 text-xs text-ink-3">Certificate numbers are on the People page.</p>
      </fieldset>
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-2 text-sm text-red-300">{error}</p>}
      {(dirty || saved) && (
        <button type="button" disabled={pending || !dirty} onClick={save} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-bold text-canvas disabled:opacity-60">
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {saved && !dirty ? "Saved" : "Save"}
        </button>
      )}
    </div>
  );
}
