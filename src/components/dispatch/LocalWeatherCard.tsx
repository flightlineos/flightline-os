"use client";

import { useEffect, useState } from "react";
import { CATEGORY_STYLES, summarizeMetar } from "@/lib/weather/category";
import type { StationView } from "./WeatherBarView";

type LocalPayload = {
  station: StationView | null;
  stationName: string | null;
  distanceNm: number | null;
};

const zulu = (sec: number) => {
  const d = new Date(sec * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}Z`;
};

export default function LocalWeatherCard() {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [data, setData] = useState<LocalPayload | null>(null);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    let cancelled = false;
    fetch("/api/weather/local")
      .then((res) => {
        if (!res.ok) throw new Error("Weather fetch failed");
        return res.json() as Promise<LocalPayload>;
      })
      .then((json) => {
        if (!cancelled) {
          setData(json);
          setNowSec(Math.floor(Date.now() / 1000));
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (status === "loading") {
    return (
      <article
        aria-busy="true"
        className="flex min-w-[17rem] shrink-0 snap-start flex-col justify-between liquid-glass rounded-2xl p-3.5 transition hover:border-white/25"
      >
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs uppercase tracking-wider text-ink-3">Nearest AWC Station</span>
          <span className="h-5 w-14 animate-pulse rounded bg-panel-2" />
        </div>
        <p className="mt-4 text-xs text-ink-3">Fetching aviationweather.gov METAR…</p>
      </article>
    );
  }

  const metar = data?.station?.wx?.metar ?? null;
  if (status === "error" || !data?.station || !metar) return null;

  const { airport, wx } = data.station;
  const s = summarizeMetar(metar, nowSec, airport);
  const old = s.ageMinutes > 90;

  return (
    <article className="min-w-[17rem] shrink-0 snap-start liquid-glass rounded-2xl border-emerald-400/35 p-3.5 transition hover:border-emerald-300/50">
      <header className="flex items-center justify-between gap-2">
        <h2 className="font-mono text-base font-bold tracking-wide text-ink">
          {airport.icao}
          <span className="ml-2 rounded-sm border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            Local{data.distanceNm !== null ? ` · ${data.distanceNm} NM` : ""}
          </span>
        </h2>
        <span className={`rounded px-2 py-0.5 font-mono text-xs font-bold tracking-wide ${CATEGORY_STYLES[s.category]}`}>
          {s.category}
        </span>
      </header>

      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        <dt className="text-ink-3">Wind</dt>
        <dd className="font-mono font-medium tabular-nums text-ink">{s.wind} kt</dd>
        <dt className="text-ink-3">Visibility</dt>
        <dd className="font-mono font-medium tabular-nums text-ink">{s.visibility}</dd>
        <dt className="text-ink-3">Ceiling</dt>
        <dd className="font-mono font-medium tabular-nums text-ink">{s.ceiling}</dd>
      </dl>

      <p className={`mt-2 font-mono text-xs tabular-nums ${old ? "font-semibold text-amber-300" : "text-ink-3"}`}>
        METAR {zulu(metar.obsTime)} · {s.ageMinutes} min old · AWC
      </p>

      {(metar.raw || wx?.taf?.raw) && (
        <details className="mt-2 text-xs text-ink-2">
          <summary className="flex min-h-[48px] cursor-pointer items-center font-medium text-ink-2">
            Raw METAR / TAF
          </summary>
          {metar.raw && (
            <pre className="whitespace-pre-wrap break-words rounded border border-line bg-canvas p-2 font-mono leading-relaxed text-ink-2">
              {metar.raw}
            </pre>
          )}
          {wx?.taf?.raw && (
            <pre className="mt-1 whitespace-pre-wrap break-words rounded border border-line bg-canvas p-2 font-mono leading-relaxed text-ink-2">
              {wx.taf.raw}
            </pre>
          )}
        </details>
      )}
    </article>
  );
}
