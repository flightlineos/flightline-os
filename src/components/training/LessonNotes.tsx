import type { Debrief } from "@/lib/training/debrief";

const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** Read-only lesson notes. Used for "Last time" on the next flight, the flight's own notes, and the student's view. */
export default function LessonNotes({ d, title, showMeta = true, className = "" }: { d: Debrief; title?: string; showMeta?: boolean; className?: string }) {
  const meta = [fmt(d.lessonDate), d.cfiName ? `with ${d.cfiName}` : null, d.tail].filter(Boolean).join(" · ");
  return (
    <div className={`rounded-xl border border-sky-400/30 bg-sky-400/[0.06] p-3 text-sm ${className}`}>
      {title && <p className="text-xs font-bold uppercase tracking-wide text-sky-300">{title}</p>}
      {showMeta && <p className="mt-0.5 text-xs text-ink-3">{meta}</p>}
      <dl className="mt-2 space-y-1.5">
        {d.covered.length > 0 && (
          <div>
            <dt className="sr-only">Covered</dt>
            <dd className="flex flex-wrap gap-1">{d.covered.map((c) => <span key={c} className="rounded-md bg-panel px-1.5 py-0.5 text-xs font-medium text-ink">{c}</span>)}</dd>
          </div>
        )}
        {d.wentWell && <div><dt className="inline font-semibold text-ink-2">Went well: </dt><dd className="inline text-ink">{d.wentWell}</dd></div>}
        {d.workOn && <div><dt className="inline font-semibold text-amber-200">Work on: </dt><dd className="inline text-ink">{d.workOn}</dd></div>}
        {d.nextUp && <div><dt className="inline font-semibold text-emerald-300">Next: </dt><dd className="inline text-ink">{d.nextUp}</dd></div>}
      </dl>
    </div>
  );
}
