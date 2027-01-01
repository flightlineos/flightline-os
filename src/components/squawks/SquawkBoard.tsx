"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, TriangleAlert, Wrench } from "lucide-react";
import { newDraft, uploadPhotos, type PhotoItem, type SquawkDraft } from "@/components/checkin/drafts";
import PhotoPicker from "@/components/checkin/PhotoPicker";
import { fmtTime } from "@/lib/dispatch/time";
import type { SquawkBoardData } from "@/lib/squawks/load";
import { reportSquawk, resolveSquawk } from "@/lib/squawks/actions";
import { demoStep } from "@/lib/demo/guide";

const fmtDay = (ms: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(ms);

const SEVERITIES = [
  { value: "minor", label: "Minor", hint: "Stays on the schedule" },
  { value: "grounding", label: "Grounding", hint: "Can't be booked" },
] as const;

function ReportForm({ data, onDone }: { data: SquawkBoardData; onDone: () => void }) {
  const [aircraftId, setAircraftId] = useState("");
  const [drafts, setDrafts] = useState<SquawkDraft[]>([newDraft()]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const d = drafts[0];
  const patch = (p: Partial<SquawkDraft>) => setDrafts((cur) => [{ ...cur[0], ...p }]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!aircraftId) return setError("Choose the aircraft");
    if (!d.description.trim()) return setError("Describe the problem");
    start(async () => {
      const res = await reportSquawk({ aircraftId, description: d.description, severity: d.severity });
      if (!res.ok) return setError(res.message);
      if (res.aircraftStatus === "grounded") demoStep("ground");
      let photosOk = true;
      if (d.photos.length) {
        photosOk = await uploadPhotos(res.squawkId, d.photos, (id, patch) => setDrafts((cur) => cur.map((x, i) => (i === 0 ? { ...x, photos: x.photos.map((p: PhotoItem) => (p.id === id ? { ...p, ...patch } : p)) } : x))));
      }
      setNotice(res.aircraftStatus === "grounded" ? `Reported. ${res.groundedReason ?? "The aircraft is grounded."}` : "Reported.");
      if (photosOk) { setDrafts([newDraft()]); setAircraftId(""); onDone(); } else setError("The squawk was saved but some photos didn't upload. Open it from the list below to add them again.");
    });
  }

  return (
    <form onSubmit={submit} className="liquid-glass rounded-2xl p-4" aria-label="Report a squawk">
      <fieldset disabled={pending} className="space-y-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink"><Wrench className="h-4 w-4 text-emerald-400" aria-hidden /> Report a squawk</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="sq-aircraft" className="mb-1.5 block text-xs font-semibold text-ink-2">Aircraft</label>
            <select id="sq-aircraft" value={aircraftId} onChange={(e) => setAircraftId(e.target.value)} className="liquid-glass-pill h-12 w-full rounded-xl px-3 text-base text-ink sm:text-sm">
              <option value="">Choose an aircraft</option>
              {data.aircraft.map((a) => <option key={a.id} value={a.id}>{a.tail}{a.status !== "available" ? ` (${a.status})` : ""}</option>)}
            </select>
          </div>
          <div>
            <p id="sq-severity" className="mb-1.5 text-xs font-semibold text-ink-2">How serious is it?</p>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="sq-severity">
              {SEVERITIES.map((v) => (
                <label key={v.value} className={`flex min-h-[48px] cursor-pointer flex-col items-start justify-center rounded-xl border px-3 py-1.5 transition has-focus-visible:outline-2 has-focus-visible:outline-accent ${d.severity === v.value ? (v.value === "grounding" ? "border-red-500 bg-red-500/20 text-ink" : "border-emerald-500 bg-emerald-500/15 text-ink") : "border-line bg-panel-2/70 text-ink-2 hover:text-ink"}`}>
                  <input type="radio" className="sr-only" name="sq-severity" checked={d.severity === v.value} onChange={() => patch({ severity: v.value })} />
                  <span className="text-sm font-bold leading-tight">{v.label}</span>
                  <span className="text-[11px] text-ink-2">{v.hint}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
        {d.severity === "grounding" && (
          <p className="flex items-start gap-2 rounded-xl bg-red-500/10 p-3 text-sm text-red-300"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> The aircraft is grounded immediately and the school is notified.</p>
        )}
        <div>
          <label htmlFor="sq-desc" className="mb-1.5 block text-xs font-semibold text-ink-2">What&apos;s wrong?</label>
          <textarea id="sq-desc" rows={3} maxLength={4000} value={d.description} onChange={(e) => patch({ description: e.target.value })} placeholder="What did you notice? Where on the aircraft?" className="liquid-glass-pill block w-full rounded-xl p-3 text-base text-ink sm:text-sm" />
        </div>
        {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
        {notice && !error && <p role="status" className="rounded-xl bg-emerald-500/10 p-3 text-sm font-medium text-emerald-300">{notice}</p>}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <PhotoPicker photos={d.photos} onChange={(photos: PhotoItem[]) => patch({ photos })} />
          <button type="submit" className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 text-sm font-bold text-canvas hover:bg-emerald-400 disabled:opacity-60 sm:h-11 sm:w-auto">
            {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Submit squawk
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export default function SquawkBoard({ data }: { data: SquawkBoardData }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("open");
  const canResolve = data.viewerRole === "admin" || data.viewerRole === "dispatcher";
  const [resolving, setResolving] = useState<string | null>(null);
  const openCount = data.squawks.filter((s) => s.status === "open").length;
  const shown = data.squawks.filter((s) => filter === "all" || s.status === "open");

  return (
    <main className="mx-auto max-w-[110rem] space-y-4 p-3 md:p-4">
      <div>
        <h1 className="text-xl font-bold text-ink">Squawks</h1>
        <p className="text-sm text-ink-3">Report a problem with an airplane, and see what&apos;s still open.</p>
      </div>
      <ReportForm data={data} onDone={() => router.refresh()} />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter squawks">
        {(["open", "all"] as const).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold sm:min-h-[32px] ${filter === f ? "border-emerald-500 bg-emerald-500 text-canvas" : "border-line bg-panel text-ink-2 hover:text-ink"}`}>{f === "open" ? `Open (${openCount})` : `All (${data.squawks.length})`}</button>
        ))}
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}

      {shown.length === 0 && <p className="rounded-2xl border border-line bg-panel p-4 text-sm text-ink-2">No {filter === "open" ? "open " : ""}squawks.</p>}
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {shown.map((s) => {
          const grounding = s.severity === "grounding" && s.status === "open";
          return (
            <li key={s.id} className={`liquid-glass flex flex-col justify-between gap-3 rounded-2xl p-4 ${grounding ? "border-red-500/70!" : ""}`}>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-mono text-base font-bold tracking-wide text-ink">{s.tail}</h3>
                  <span className="flex flex-wrap justify-end gap-1.5">
                    {s.severity === "grounding"
                      ? <span className="inline-flex items-center gap-1 rounded-full bg-red-500/20 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-red-300"><TriangleAlert className="h-3 w-3" aria-hidden /> Grounding</span>
                      : <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[11px] uppercase text-ink-2">Minor</span>}
                    {s.status === "resolved" && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-emerald-300"><CheckCircle2 className="h-3 w-3" aria-hidden /> Resolved</span>}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{s.description}</p>
                {s.photos.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {s.photos.map((p) => (
                      <li key={p.path}>
                        <a href={p.url} target="_blank" rel="noopener noreferrer" className="block h-20 w-20 overflow-hidden rounded-xl border border-line">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={p.url} alt={`Photo for ${s.tail} squawk`} className="h-full w-full object-cover" loading="lazy" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex min-h-[44px] items-center justify-between gap-3 border-t border-white/10 pt-3">
                <p className="min-w-0 text-xs text-ink-2">{s.reportedBy}<br /><span className="font-mono tabular-nums text-ink-3">{fmtDay(s.createdAtMs, data.timezone)} {fmtTime(s.createdAtMs, data.timezone)}</span></p>
                {canResolve && s.status === "open" && (
                  <button type="button" disabled={pending} onClick={() => { setError(null); setResolving(s.id); start(async () => { const r = await resolveSquawk({ squawkId: s.id }); if (!r.ok) setError(r.message); else router.refresh(); }); }} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-60 sm:h-9">
                    {pending && resolving === s.id && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} Mark resolved
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-ink-3">Photo links expire after 5 minutes; reload the page for fresh ones. Resolving a squawk does not return a grounded aircraft to service.</p>
    </main>
  );
}
