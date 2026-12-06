"use client";

import { useId } from "react";

import { Plus, Trash2, TriangleAlert } from "lucide-react";
import PhotoPicker from "./PhotoPicker";
import { newDraft, type PhotoItem, type SquawkDraft } from "./drafts";

type Props = { drafts: SquawkDraft[]; onChange: (next: SquawkDraft[]) => void; disabled?: boolean; max?: number; errors?: Record<string, string> };

export default function SquawkFields({ drafts, onChange, disabled, max = 10, errors = {} }: Props) {
  const uid = useId();
  const patch = (key: string, p: Partial<SquawkDraft>) => onChange(drafts.map((d) => (d.key === key ? { ...d, ...p } : d)));
  return (
    <div className="space-y-3">
      {drafts.map((d, i) => (
        <fieldset key={d.key} disabled={disabled} className="rounded-lg border border-line bg-panel p-3">
          <div className="flex items-center justify-between">
            <legend className="text-sm font-semibold text-ink">Squawk {i + 1}</legend>
            <button type="button" onClick={() => { d.photos.forEach((p) => URL.revokeObjectURL(p.previewUrl)); onChange(drafts.filter((x) => x.key !== d.key)); }} aria-label={`Remove squawk ${i + 1}`} className="inline-flex h-12 w-12 items-center justify-center rounded-lg text-ink-2 hover:bg-white/5">
              <Trash2 className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <label htmlFor={`sq-desc-${uid}-${i}`} className="sr-only">Describe the problem</label>
          <textarea id={`sq-desc-${uid}-${i}`} rows={3} maxLength={4000} value={d.description} onChange={(e) => patch(d.key, { description: e.target.value })} placeholder="What did you notice? Where on the aircraft?" className="w-full rounded-lg border border-line p-3 text-base" />
          {errors[d.key] && <p role="alert" className="mt-1 text-sm text-red-300">{errors[d.key]}</p>}

          <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Severity">
            {(["minor", "grounding"] as const).map((s) => (
              <label key={s} className={`flex min-h-[48px] cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold ${d.severity === s ? (s === "grounding" ? "border-red-700 bg-red-700 text-white" : "border-emerald-500 bg-emerald-500 text-canvas") : "border-line bg-panel text-ink"}`}>
                <input type="radio" className="sr-only" name={`sev-${uid}-${i}`} checked={d.severity === s} onChange={() => patch(d.key, { severity: s })} />
                {s === "minor" ? "Minor" : "Grounding"}
              </label>
            ))}
          </div>
          {d.severity === "grounding" && (
            <p className="mt-2 flex items-start gap-2 rounded-lg bg-red-500/10 p-2 text-sm text-red-300"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> The aircraft is grounded immediately and the school is notified.</p>
          )}

          <div className="mt-3">
            <PhotoPicker photos={d.photos} onChange={(photos: PhotoItem[]) => patch(d.key, { photos })} />
          </div>
        </fieldset>
      ))}
      {drafts.length < max && (
        <button type="button" disabled={disabled} onClick={() => onChange([...drafts, newDraft()])} className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-dashed border-line bg-panel px-4 text-sm font-semibold text-ink hover:bg-white/5">
          <Plus className="h-5 w-5" aria-hidden /> {drafts.length ? "Add another squawk" : "Report a squawk"}
        </button>
      )}
    </div>
  );
}
