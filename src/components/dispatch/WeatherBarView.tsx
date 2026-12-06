"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { setHomeAirport, setHomeAirportByIcao } from "@/lib/dispatch/actions";
import { CATEGORY_STYLES, summarizeMetar } from "@/lib/weather/category";
import type { AirportLite } from "@/lib/dispatch/types";
import type { Metar, Taf } from "@/lib/weather/types";

export type StationView = {
  airport: AirportLite;
  wx: { metar: Metar | null; taf: Taf | null; fetchedAt: string; stale: boolean } | null;
};

const zulu = (sec: number) => {
  const d = new Date(sec * 1000);
  return String(d.getUTCHours()).padStart(2, "0") + String(d.getUTCMinutes()).padStart(2, "0") + "Z";
};

export default function WeatherBarView({ stations, nowSec, allAirports = [], canSwitchHome = false }: { stations: StationView[]; nowSec: number; allAirports?: AirportLite[]; canSwitchHome?: boolean; }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [icaoDraft, setIcaoDraft] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  if (stations.length === 0) return null;
  const selectableAirports = allAirports.length > 0 ? allAirports : stations.map((s) => s.airport);
  function startEditing(currentIcao: string) { if (!canSwitchHome) return; setErrorMsg(null); setIcaoDraft(currentIcao); setEditing(true); }
  function submitIcao(rawCode: string, currentIcao: string) {
    const cleaned = rawCode.trim().toUpperCase();
    if (!cleaned || cleaned === currentIcao) { setEditing(false); setErrorMsg(null); return; }
    setErrorMsg(null);
    startTransition(async () => {
      const existing = selectableAirports.find((a) => a.icao.toUpperCase() === cleaned);
      const res = existing ? await setHomeAirport(existing.id) : await setHomeAirportByIcao(cleaned);
      if (!res.ok) { setErrorMsg(res.message); return; }
      setEditing(false);
      router.refresh();
    });
  }
  return (
    <section aria-label="Airport weather" className="flex snap-x gap-3 overflow-x-auto pb-1">
      {stations.slice(0, 1).map(({ airport, wx }) => {
        const metar = wx?.metar ?? null;
        const s = metar ? summarizeMetar(metar, nowSec, airport) : null;
        const old = s !== null && (s.ageMinutes > 90 || (wx?.stale ?? false));
        return (
          <article key={airport.id} className="min-w-[17rem] max-w-sm shrink-0 snap-start liquid-glass rounded-2xl p-3.5 transition hover:border-white/25">
            <header className="flex flex-wrap items-center justify-between gap-2">
              {editing && canSwitchHome ? (
                <form onSubmit={(e) => { e.preventDefault(); submitIcao(icaoDraft, airport.icao); }} className="flex flex-wrap items-center gap-1.5">
                  <input autoFocus type="text" list="saved-home-airports" maxLength={4} aria-label="Home airport ICAO code" value={icaoDraft} disabled={isPending} onChange={(e) => setIcaoDraft(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === "Escape") { setEditing(false); setErrorMsg(null); } }} className="w-24 rounded-lg border border-emerald-500 bg-panel-2 px-2 py-0.5 font-mono text-base font-bold uppercase tracking-wide text-ink focus:outline-none disabled:opacity-50" />
                  {selectableAirports.length > 1 && (<datalist id="saved-home-airports">{selectableAirports.map((a) => (<option key={a.id} value={a.icao} />))}</datalist>)}
                  <button type="submit" disabled={isPending || !icaoDraft.trim()} className="rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-canvas transition hover:brightness-110 disabled:opacity-50">{isPending ? "Saving..." : "Save"}</button>
                  <button type="button" disabled={isPending} onClick={() => { setEditing(false); setErrorMsg(null); }} className="rounded-lg border border-line px-2 py-1 text-xs font-medium text-ink-2 hover:text-ink disabled:opacity-50">Cancel</button>
                </form>
              ) : (
                <div className="flex items-center gap-2">
                  {canSwitchHome ? (
                    <button type="button" onClick={() => startEditing(airport.icao)} title="Click to change home airport" className="group inline-flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 -ml-1.5 font-mono text-base font-bold tracking-wide text-ink transition hover:bg-white/10 hover:text-emerald-400"><span>{airport.icao}</span><Pencil className="h-3.5 w-3.5 text-ink-3 transition group-hover:text-emerald-400" aria-hidden /></button>
                  ) : (<h2 className="font-mono text-base font-bold tracking-wide text-ink">{airport.icao}</h2>)}
                  {airport.isHome && (<span className="rounded-sm border border-line px-1.5 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-wider text-ink-2">Home</span>)}
                </div>
              )}
              {s ? (<span className={"rounded px-2 py-0.5 font-mono text-xs font-bold tracking-wide " + CATEGORY_STYLES[s.category]}>{s.category}</span>) : (<span className={"rounded px-2 py-0.5 font-mono text-xs font-bold tracking-wide " + CATEGORY_STYLES.UNKNOWN}>NO METAR</span>)}
            </header>
            {errorMsg && <p className="mt-1.5 text-xs font-medium text-red-300">{errorMsg}</p>}
            {s ? (<><dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm"><dt className="text-ink-3">Wind</dt><dd className="font-mono font-medium tabular-nums text-ink">{s.wind} kt</dd><dt className="text-ink-3">Visibility</dt><dd className="font-mono font-medium tabular-nums text-ink">{s.visibility}</dd><dt className="text-ink-3">Ceiling</dt><dd className="font-mono font-medium tabular-nums text-ink">{s.ceiling}</dd>{s.runway && (<><dt className="text-ink-3">Best runway</dt><dd className="font-mono font-medium tabular-nums text-ink">{s.runway.label} · XW {s.runway.crosswindKt} · {s.runway.headwindKt >= 0 ? "HW" : "TW"} {Math.abs(s.runway.headwindKt)}</dd></>)}</dl><p className={"mt-2 font-mono text-xs tabular-nums " + (old ? "font-semibold text-amber-300" : "text-ink-3")}>METAR {zulu(metar!.obsTime)} · {s.ageMinutes} min old{wx?.stale ? " · FAA unreachable, showing cached data" : ""}</p></>) : (<p className="mt-2 text-sm text-ink-2">No current METAR for this station. Flights here show gray (no weather data).</p>)}
            {(metar?.raw || wx?.taf?.raw) && (<details className="mt-2 text-xs text-ink-2"><summary className="flex min-h-[48px] cursor-pointer items-center font-medium text-ink-2">Raw METAR / TAF</summary>{metar?.raw && (<pre className="whitespace-pre-wrap break-words rounded border border-line bg-canvas p-2 font-mono leading-relaxed text-ink-2">{metar.raw}</pre>)}{wx?.taf?.raw && (<pre className="mt-1 whitespace-pre-wrap break-words rounded border border-line bg-canvas p-2 font-mono leading-relaxed text-ink-2">{wx.taf.raw}</pre>)}</details>)}
          </article>
        );
      })}
    </section>
  );
}
