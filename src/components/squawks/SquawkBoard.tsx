"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, TriangleAlert } from "lucide-react";
import { newDraft, uploadPhotos, type PhotoItem, type SquawkDraft } from "@/components/checkin/drafts";
import SquawkFields from "@/components/checkin/SquawkFields";
import { fmtTime } from "@/lib/dispatch/time";
import type { SquawkBoardData } from "@/lib/squawks/load";
import { reportSquawk, resolveSquawk } from "@/lib/squawks/actions";
import { demoStep } from "@/lib/demo/guide";

const fmtDay = (ms: number, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(ms);

function ReportForm({ data, onDone }: { data: SquawkBoardData; onDone: () => void }) {
  const [aircraftId, setAircraftId] = useState("");
  const [drafts, setDrafts] = useState<SquawkDraft[]>([newDraft()]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const d = drafts[0];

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
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-line bg-panel p-4" aria-label="Report a squawk">
      <h2 className="text-base font-bold text-ink">Report a squawk</h2>
      <div>
        <label htmlFor="sq-aircraft" className="mb-1 block text-sm font-medium text-ink-2">Aircraft</label>
        <select id="sq-aircraft" value={aircraftId} onChange={(e) => setAircraftId(e.target.value)} className="h-12 w-full rounded-lg border border-line bg-panel px-3 text-base">
          <option value="">Choose an aircraft…</option>
          {data.aircraft.map((a) => <option key={a.id} value={a.id}>{a.tail}{a.status !== "available" ? ` (${a.status})` : ""}</option>)}
        </select>
      </div>
      <SquawkFields drafts={drafts} onChange={(n) => setDrafts(n.length ? n : [newDraft()])} disabled={pending} max={1} />
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
      {notice && !error && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm font-medium text-emerald-300">{notice}</p>}
      <button type="submit" disabled={pending} className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-base font-bold text-canvas disabled:opacity-60">
        {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} Submit squawk
      </button>
    </form>
  );
}

export default function SquawkBoard({ data }: { data: SquawkBoardData }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("open");
  const canResolve = data.viewerRole === "admin" || data.viewerRole === "dispatcher";
  const shown = data.squawks.filter((s) => filter === "all" || s.status === "open");

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-3">
      <h1 className="text-xl font-bold text-ink">Squawks</h1>
      <ReportForm data={data} onDone={() => router.refresh()} />

      <div className="flex gap-2" role="group" aria-label="Filter">
        {(["open", "all"] as const).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-[48px] rounded-lg border px-4 text-sm font-semibold ${filter === f ? "border-emerald-500 bg-emerald-500 text-canvas" : "border-line bg-panel text-ink"}`}>{f === "open" ? "Open" : "All"}</button>
        ))}
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}

      {shown.length === 0 && <p className="rounded-lg bg-panel-2 p-4 text-ink-2">No {filter === "open" ? "open " : ""}squawks.</p>}
      <ul className="space-y-3">
        {shown.map((s) => (
          <li key={s.id} className={`rounded-xl border p-4 ${s.severity === "grounding" && s.status === "open" ? "border-red-500/60 bg-red-500/10" : "border-line bg-panel"}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-lg font-bold tracking-wide text-ink">{s.tail}</span>
              {s.severity === "grounding" && <span className="inline-flex items-center gap-1 rounded-md bg-red-700 px-2 py-1 text-xs font-bold text-white"><TriangleAlert className="h-3 w-3" aria-hidden /> GROUNDING</span>}
              {s.status === "resolved" && <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-xs font-bold text-white"><CheckCircle2 className="h-3 w-3" aria-hidden /> RESOLVED</span>}
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{s.description}</p>
            <p className="mt-1 text-xs text-ink-3">{s.reportedBy} · <span className="font-mono tabular-nums">{fmtDay(s.createdAtMs, data.timezone)} {fmtTime(s.createdAtMs, data.timezone)}</span></p>
            {s.photos.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {s.photos.map((p) => (
                  <li key={p.path}>
                    <a href={p.url} target="_blank" rel="noopener noreferrer" className="block h-24 w-24 overflow-hidden rounded-lg border border-line">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={`Photo for ${s.tail} squawk`} className="h-full w-full object-cover" loading="lazy" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {canResolve && s.status === "open" && (
              <button type="button" disabled={pending} onClick={() => { setError(null); start(async () => { const r = await resolveSquawk({ squawkId: s.id }); if (!r.ok) setError(r.message); else router.refresh(); }); }} className="mt-3 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-line bg-panel px-4 text-sm font-semibold hover:bg-white/5 disabled:opacity-60">
                {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Mark resolved
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-3">Photo links expire after 5 minutes; reload the page for fresh ones. Resolving a squawk does not return a grounded aircraft to service.</p>
    </main>
  );
}
