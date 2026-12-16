"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2, Plus, Send } from "lucide-react";
import { COMMON_ITEMS, type Debrief } from "@/lib/training/debrief";
import { saveDebrief } from "@/lib/training/debrief-actions";
import { saveFlightTime } from "@/lib/training/progress-actions";
import type { FlightTimeRecord } from "@/lib/training/progress-load";
import FlightTimeFields, { draftFrom, isBlank, parseDraft } from "./FlightTimeFields";
import { demoStep } from "@/lib/demo/guide";

const MINE_KEY = "flightline:debrief-items";
const field = "w-full rounded-lg border border-line bg-panel px-3 py-2 text-base text-ink";
const lbl = "mb-1 block text-sm font-medium text-ink-2";

/** Lesson notes in ~30 seconds: tap what you covered, one line each for "work on" and "next". */
export default function DebriefForm({ reservationId, studentName, initial, planned, onDone, onSkip, flightType, initialTime }: {
  reservationId: string; studentName: string; initial?: Debrief | null; planned?: string | null;
  /** Airplane flights also log cross-country/night/instrument time for hours tracking. */
  flightType?: "dual" | "solo" | "ground" | "sim"; initialTime?: FlightTimeRecord | null;
  onDone: (sent: boolean) => void; onSkip?: () => void;
}) {
  const [covered, setCovered] = useState<string[]>(initial?.covered ?? []);
  const [mine, setMine] = useState<string[]>([]);
  const [extra, setExtra] = useState("");
  const [wentWell, setWentWell] = useState(initial?.wentWell ?? "");
  const [workOn, setWorkOn] = useState(initial?.workOn ?? "");
  const [nextUp, setNextUp] = useState(initial?.nextUp ?? "");
  const [time, setTime] = useState(draftFrom(initialTime));
  const logsTime = flightType === "dual" || flightType === "solo";
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const first = studentName.split(/\s+/)[0];

  // Items this instructor added before show up as chips too.
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(MINE_KEY) ?? "[]"); if (Array.isArray(v)) setMine(v.filter((x) => typeof x === "string").slice(0, 30)); } catch { /* ignore */ } }, []);
  const chips = [...new Set([...COMMON_ITEMS, ...mine, ...covered])];
  const on = (c: string) => covered.some((x) => x.toLowerCase() === c.toLowerCase());
  const toggle = (c: string) => setCovered((cur) => (on(c) ? cur.filter((x) => x.toLowerCase() !== c.toLowerCase()) : [...cur, c]));
  function addExtra() {
    const v = extra.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!v) return;
    if (!on(v)) setCovered((cur) => [...cur, v]);
    if (!COMMON_ITEMS.some((c) => c.toLowerCase() === v.toLowerCase()) && !mine.some((c) => c.toLowerCase() === v.toLowerCase())) {
      const next = [v, ...mine].slice(0, 30);
      setMine(next);
      try { localStorage.setItem(MINE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    }
    setExtra("");
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const t = logsTime && (!isBlank(time) || initialTime) ? parseDraft(time) : null;
    if (t && !t.ok) return setError(t.message);
    start(async () => {
      // Flight time first: if it's wrong (e.g. more than the Hobbs), nothing is sent yet.
      if (t?.ok) {
        const tr = await saveFlightTime({ reservationId, ...t.value });
        if (!tr.ok) return setError(`Flight time: ${tr.message}`);
      }
      const res = await saveDebrief({ reservationId, covered, wentWell, workOn, nextUp });
      if (!res.ok) return setError(res.message);
      demoStep("notes");
      onDone(res.sent);
    });
  }

  return (
    <form onSubmit={submit} aria-label="Lesson notes" className="space-y-3 rounded-xl border border-line bg-panel p-3">
      <div>
        <h3 className="text-base font-bold text-ink">Lesson notes for {first}</h3>
        <p className="text-xs text-ink-3">{initial ? "Changes are saved to the record. They aren't sent again." : `Sent to ${first}'s phone and email, and shown on their next flight as "Last time".`}</p>
      </div>
      {planned && <p className="rounded-lg bg-panel-2 p-2 text-xs text-ink-2"><span className="font-semibold">Planned last time:</span> {planned}</p>}
      <fieldset>
        <legend className={lbl}>Covered</legend>
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button key={c} type="button" aria-pressed={on(c)} onClick={() => toggle(c)} className={`min-h-[36px] rounded-full border px-3 text-sm font-medium ${on(c) ? "border-emerald-500 bg-emerald-500 text-canvas" : "border-line bg-panel-2 text-ink hover:border-ink-3"}`}>{c}</button>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <label htmlFor={`extra-${reservationId}`} className="sr-only">Add another item</label>
          <input id={`extra-${reservationId}`} value={extra} maxLength={60} onChange={(e) => setExtra(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addExtra(); } }} placeholder="Add another…" className={`${field} h-11`} />
          <button type="button" onClick={addExtra} aria-label="Add item" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line bg-panel-2 text-ink"><Plus className="h-5 w-5" aria-hidden /></button>
        </div>
      </fieldset>
      <div>
        <label htmlFor={`work-${reservationId}`} className={lbl}>Work on</label>
        <textarea id={`work-${reservationId}`} rows={2} maxLength={2000} value={workOn} onChange={(e) => setWorkOn(e.target.value)} placeholder="e.g. Holding altitude in steep turns (±100 ft)" className={field} />
      </div>
      <div>
        <label htmlFor={`next-${reservationId}`} className={lbl}>Next lesson</label>
        <input id={`next-${reservationId}`} maxLength={1000} value={nextUp} onChange={(e) => setNextUp(e.target.value)} placeholder="e.g. Power-on stalls, then pattern work" className={`${field} h-11`} />
      </div>
      <div>
        <label htmlFor={`well-${reservationId}`} className={lbl}>Went well <span className="font-normal text-ink-3">(optional)</span></label>
        <input id={`well-${reservationId}`} maxLength={2000} value={wentWell} onChange={(e) => setWentWell(e.target.value)} placeholder="e.g. Great radio calls" className={`${field} h-11`} />
      </div>
      {logsTime && (
        <details open={!!initialTime && !isBlank(draftFrom(initialTime))} className="rounded-lg border border-line bg-panel-2 px-3">
          <summary className="min-h-[44px] cursor-pointer py-3 text-sm font-semibold text-ink">Flight time <span className="font-normal text-ink-3">(cross-country, night, instrument, landings)</span></summary>
          <div className="pb-3"><FlightTimeFields id={reservationId} solo={flightType === "solo"} d={time} onChange={setTime} /></div>
        </details>
      )}
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-base font-bold text-canvas disabled:opacity-60">
          {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Send className="h-5 w-5" aria-hidden />} {initial ? "Save changes" : `Send to ${first}`}
        </button>
        {onSkip && <button type="button" disabled={pending} onClick={onSkip} className="min-h-[52px] rounded-lg border border-line bg-panel-2 px-4 text-sm font-semibold text-ink">{initial ? "Cancel" : "Skip"}</button>}
      </div>
    </form>
  );
}
