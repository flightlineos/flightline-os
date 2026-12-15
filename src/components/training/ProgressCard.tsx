import { CheckCircle2, Download, GraduationCap } from "lucide-react";
import type { StudentProgress } from "@/lib/training/progress-load";

const fmtHave = (v: number, unit: string) => (unit === "hr" ? v.toFixed(1) : String(v));
const unitLabel = (unit: string, need: number) => (unit === "hr" ? "hr" : unit === "flight" ? (need === 1 ? "flight" : "flights") : "landings");

/** Hours toward the Private Pilot certificate (61.109(a)), from checked-in flights plus starting hours. */
export default function ProgressCard({ p, csvHref, title = "Private Pilot progress", id, compact = false }: { p: StudentProgress; csvHref?: string; title?: string; id?: string; compact?: boolean }) {
  const groups = ["Totals", "Dual training", "Solo"] as const;
  const { items, met, pct } = p.progress;
  if (p.goal === "none") {
    const t = p.totals;
    return (
      <section id={id} aria-label="Flight log" className={compact ? "" : "scroll-mt-4 rounded-2xl border border-line bg-panel p-4"}>
        <h2 className="flex items-center gap-2 text-base font-bold text-ink"><GraduationCap className="h-5 w-5 text-emerald-400" aria-hidden /> Flight log</h2>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
          {[["Total", t.total], ["Dual", t.dual], ["Solo / PIC", t.solo]].map(([l, v]) => (
            <div key={l as string} className="rounded-lg bg-panel-2 p-2"><dt className="text-xs text-ink-3">{l}</dt><dd className="font-mono text-lg font-bold tabular-nums text-ink">{(v as number).toFixed(1)}</dd></div>
          ))}
        </dl>
        {csvHref && (
          <a href={csvHref} className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line bg-panel-2 px-3 text-sm font-semibold text-ink hover:border-emerald-500">
            <Download className="h-4 w-4" aria-hidden /> Download flight log (CSV)
          </a>
        )}
        <p className="mt-3 text-xs text-ink-3">Flights checked in at your school{p.hasPrior ? " plus hours logged before" : ""}. Your logbook is the official record.</p>
      </section>
    );
  }
  return (
    <section id={id} aria-label={title} className={compact ? "" : "scroll-mt-4 rounded-2xl border border-line bg-panel p-4"}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-ink"><GraduationCap className="h-5 w-5 text-emerald-400" aria-hidden /> {title}</h2>
          <p className="text-xs text-ink-3">{met} of {items.length} requirements met · {p.totals.total.toFixed(1)} hr total</p>
        </div>
        <span className="font-mono text-2xl font-bold tabular-nums text-ink">{pct}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-panel-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Overall progress">
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 space-y-3">
        {groups.map((g) => (
          <div key={g}>
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-3">{g}</p>
            <ul className="mt-1 space-y-1.5">
              {items.filter((i) => i.group === g).map((i) => (
                <li key={i.key} title={i.note}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className={`flex items-center gap-1.5 ${i.done ? "text-ink-2" : "text-ink"}`}>
                      {i.done && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-label="Met" />}{i.label}
                    </span>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-ink-2">{fmtHave(i.have, i.unit)} / {i.need} {unitLabel(i.unit, i.need)}</span>
                  </div>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-panel-2" aria-hidden>
                    <div className={`h-full rounded-full ${i.done ? "bg-emerald-500" : "bg-sky-400"}`} style={{ width: `${i.pct}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {(p.totals.sim > 0 || p.totals.ground > 0) && (
        <p className="mt-3 text-xs text-ink-2">Also: {p.totals.sim > 0 ? `${p.totals.sim.toFixed(1)} hr simulator` : ""}{p.totals.sim > 0 && p.totals.ground > 0 ? " · " : ""}{p.totals.ground > 0 ? `${p.totals.ground.toFixed(1)} hr ground` : ""} (not counted above).</p>
      )}
      {csvHref && (
        <a href={csvHref} className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line bg-panel-2 px-3 text-sm font-semibold text-ink hover:border-emerald-500">
          <Download className="h-4 w-4" aria-hidden /> Download flight log (CSV)
        </a>
      )}
      <p className="mt-3 text-xs text-ink-3">From flights checked in at your school{p.hasPrior ? " plus hours logged before" : ""}. Based on 14 CFR 61.109(a), airplane single-engine. Your logbook is the official record; your instructor confirms eligibility.</p>
    </section>
  );
}
