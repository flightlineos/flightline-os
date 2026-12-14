"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CloudSun, Layers, MapPin, Radio, RotateCcw } from "lucide-react";
import { CATEGORY_STYLES, summarizeMetar, type FlightCategory } from "@/lib/weather/category";
import type { StationView } from "./WeatherBarView";
import type { MapAirportPin } from "@/app/api/weather/local/route";

const STORAGE_KEY = "flightline_home_icao";

export type LocalPayload = {
  station: StationView | null;
  stationName: string | null;
  distanceNm: number | null;
  coords?: { lat: number; lon: number };
  stations?: MapAirportPin[];
};

type LeafletBoundsLike = {
  getSouth: () => number;
  getWest: () => number;
  getNorth: () => number;
  getEast: () => number;
};

type LeafletLayerGroupLike = {
  addTo: (map: LeafletMapLike) => LeafletLayerGroupLike;
  clearLayers: () => void;
};

type LeafletMarkerLike = {
  setLatLng: (pos: [number, number]) => LeafletMarkerLike;
  setIcon: (icon: unknown) => LeafletMarkerLike;
  bindPopup: (html: string) => LeafletMarkerLike;
  getElement: () => HTMLElement | undefined;
  addTo: (target: LeafletMapLike | LeafletLayerGroupLike) => LeafletMarkerLike;
};

type LeafletMapLike = {
  setView: (center: [number, number], zoom?: number) => void;
  flyTo: (center: [number, number], zoom?: number, opts?: { duration?: number }) => void;
  getBounds: () => LeafletBoundsLike;
  getPane: (name: string) => HTMLElement | undefined;
  on: (event: string, cb: () => void) => void;
  off: (event: string, cb: () => void) => void;
  remove: () => void;
};

const CAT_HEX: Record<FlightCategory, string> = {
  VFR: "#10b981",
  MVFR: "#3b82f6",
  IFR: "#ef4444",
  LIFR: "#d946ef",
  UNKNOWN: "#94a3b8",
};

const DEFAULT_CENTER: [number, number] = [43.879, -91.256];
const ZOOM = 7;

function beaconIcon(L: any, icao: string) {
  return L.divIcon({
    className: "",
    html: `<div style="display:flex;align-items:center;gap:4px;transform:translate(-12px,-12px)">
      <span style="width:14px;height:14px;border-radius:9999px;background:#10b981;border:2px solid #0b111a;box-shadow:0 0 14px #10b981"></span>
      <span style="padding:2px 6px;border-radius:6px;background:rgba(11,17,26,0.88);border:1px solid rgba(255,255,255,0.25);color:#f8fafc;font-family:monospace;font-size:11px;font-weight:700">${icao}</span>
    </div>`,
    iconSize: [70, 24],
  });
}

type Props = {
  /** Controlled mode: the parent picks the airport (its own picker), so the map's Home picker is hidden. */
  icao?: string;
  hideAirportControls?: boolean;
  /** Called with each weather payload the map loads (null on failure), so the parent can show the same data. */
  onData?: (payload: LocalPayload | null) => void;
  /** Called when a station dot on the map is clicked (controlled mode). */
  onSelectAirport?: (icao: string) => void;
  /** The school's home airport: the default before anyone picks their own (instead of guessing from IP). */
  schoolIcao?: string;
};

export default function LocalWeatherMap({ icao: externalIcao, hideAirportControls = false, onData, onSelectAirport, schoolIcao }: Props) {
  const schoolDefault = /^[A-Z0-9]{3,4}$/.test((schoolIcao ?? "").trim().toUpperCase()) ? schoolIcao!.trim().toUpperCase() : "";
  const controlled = externalIcao !== undefined;
  const showHomeControls = !controlled && !hideAirportControls;
  const onDataRef = useRef(onData);
  const onSelectRef = useRef(onSelectAirport);
  onDataRef.current = onData;
  onSelectRef.current = onSelectAirport;
  const requestIdRef = useRef(0);
  /** The airport under the big beacon; its regular dot is skipped so labels don't overlap. */
  const selectedIcaoRef = useRef("");
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<LeafletMapLike | null>(null);
  const markerRef = useRef<LeafletMarkerLike | null>(null);
  const airportsGroupRef = useRef<LeafletLayerGroupLike | null>(null);
  const leafletModRef = useRef<any>(null);
  const radarLayerRef = useRef<{ setOpacity: (n: number) => void } | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [homeIcao, setHomeIcao] = useState<string>("");
  const [draftIcao, setDraftIcao] = useState<string>("");
  const [editingHome, setEditingHome] = useState<boolean>(false);
  const [data, setData] = useState<LocalPayload | null>(null);
  const [hoveredPin, setHoveredPin] = useState<MapAirportPin | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(0);
  const [radarOn, setRadarOn] = useState(true);
  const radarOnRef = useRef(true);
  radarOnRef.current = radarOn;
  const [mapReady, setMapReady] = useState(false);
  const [nowSec] = useState(() => Math.floor(Date.now() / 1000));

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimerRef.current = setTimeout(() => {
      setHoveredPin(null);
    }, 160);
  }, [cancelClose]);

  const showPin = useCallback(
    (pin: MapAirportPin) => {
      cancelClose();
      setHoveredPin(pin);
    },
    [cancelClose]
  );

  const renderViewportPins = useCallback(
    (pins: MapAirportPin[]) => {
      const L = leafletModRef.current;
      const map = mapInstanceRef.current;
      const group = airportsGroupRef.current;
      if (!L || !map || !group || !map.getPane("markerPane")) return;

      group.clearLayers();
      setVisibleCount(pins.length);

      for (const pin of pins) {
        if (pin.icao === selectedIcaoRef.current) continue;
        const color = CAT_HEX[pin.category] ?? CAT_HEX.UNKNOWN;
        const icon = L.divIcon({
          className: "",
          html: `<div style="display:flex;align-items:center;gap:3px;transform:translate(-7px,-7px);cursor:pointer">
            <span style="width:10px;height:10px;border-radius:9999px;background:${color};border:1.5px solid #0b111a;box-shadow:0 0 8px ${color}"></span>
            <span style="padding:1px 4px;border-radius:4px;background:rgba(11,17,26,0.82);border:1px solid rgba(255,255,255,0.18);color:#e2e8f0;font-family:monospace;font-size:9px;font-weight:700;line-height:1.2">${pin.icao}</span>
          </div>`,
          iconSize: [52, 18],
        });

        const marker = L.marker([pin.lat, pin.lon], { icon })
          .addTo(group) as unknown as LeafletMarkerLike;

        const el = marker.getElement();
        if (el) {
          el.addEventListener("mouseenter", () => showPin(pin));
          el.addEventListener("mouseleave", scheduleClose);
          el.addEventListener("click", () => onSelectRef.current?.(pin.icao));
        }
      }
    },
    [showPin, scheduleClose]
  );

  const fetchViewportAirports = useCallback(async () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const b = map.getBounds();
    const bbox = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()]
      .map((n) => n.toFixed(3))
      .join(",");
    try {
      const res = await fetch(`/api/weather/local?bbox=${encodeURIComponent(bbox)}`);
      if (!res.ok) return;
      const json = (await res.json()) as { stations?: MapAirportPin[] };
      if (Array.isArray(json.stations)) {
        renderViewportPins(json.stations);
      }
    } catch {
      // Ignore transient pan fetch failure
    }
  }, [renderViewportPins]);

  const fetchWeatherForIcao = useCallback(async (icao?: string) => {
    const requestId = ++requestIdRef.current;
    const query = icao ? `?icao=${encodeURIComponent(icao)}` : "";
    let json: LocalPayload | null = null;
    try {
      const res = await fetch(`/api/weather/local${query}`);
      if (res.ok) json = (await res.json()) as LocalPayload;
    } catch {
      json = null;
    }
    // A newer airport was picked while this was in flight: drop the stale answer.
    if (requestId !== requestIdRef.current) return;
    if (json) setData(json);
    onDataRef.current?.(json);
  }, []);

  // Uncontrolled (dispatch board, student home): the saved Home airport, else the school's, else auto-located.
  useEffect(() => {
    if (controlled) return;
    const saved = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) ?? "" : "";
    const start = saved || schoolDefault;
    setHomeIcao(start);
    setDraftIcao(start || "KLSE");
    void fetchWeatherForIcao(start || undefined);
  }, [controlled, fetchWeatherForIcao, schoolDefault]);

  // Controlled (landing page): follow the parent's picker. Never touches the saved Home airport.
  useEffect(() => {
    if (!controlled) return;
    const clean = (externalIcao ?? "").trim().toUpperCase();
    if (!clean) return;
    setHomeIcao(clean);
    void fetchWeatherForIcao(clean);
  }, [controlled, externalIcao, fetchWeatherForIcao]);

  const handleSaveHome = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftIcao.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
    if (!cleaned) return;
    window.localStorage.setItem(STORAGE_KEY, cleaned);
    setHomeIcao(cleaned);
    setDraftIcao(cleaned);
    setEditingHome(false);
    void fetchWeatherForIcao(cleaned);
  };

  const handleResetAuto = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    setHomeIcao(schoolDefault);
    setEditingHome(false);
    void fetchWeatherForIcao(schoolDefault || undefined);
  };

  // Build the map once. Weather changes move it (below) instead of rebuilding it.
  useEffect(() => {
    let mounted = true;
    let moveTimer: ReturnType<typeof setTimeout> | null = null;
    const onMoveEnd = () => {
      if (moveTimer) clearTimeout(moveTimer);
      moveTimer = setTimeout(() => {
        void fetchViewportAirports();
      }, 220);
    };

    (async () => {
      const mod = await import("leaflet");
      const L = (mod as any).default ?? mod;
      leafletModRef.current = L;
      if (!mounted || !mapContainerRef.current) return;

      const map = L.map(mapContainerRef.current, {
        center: DEFAULT_CENTER,
        zoom: ZOOM,
        zoomControl: false,
        attributionControl: false,
      }) as unknown as LeafletMapLike;
      if (!mounted || !map.getPane("markerPane")) {
        map.remove();
        return;
      }
      mapInstanceRef.current = map;

      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 16,
      }).addTo(map);

      airportsGroupRef.current = L.layerGroup().addTo(map) as LeafletLayerGroupLike;
      markerRef.current = null;
      map.on("moveend", onMoveEnd);
      setMapReady(true);

      try {
        const rv = await fetch("https://api.rainviewer.com/public/weather-maps.json").then((r) => r.json());
        const past = rv?.radar?.past;
        const latest = Array.isArray(past) && past.length > 0 ? past[past.length - 1] : null;
        if (latest?.path && mounted && map.getPane("overlayPane")) {
          radarLayerRef.current = L.tileLayer(`https://tilecache.rainviewer.com${latest.path}/256/{z}/{x}/{y}/2/1_1.png`, {
            opacity: radarOnRef.current ? 0.62 : 0,
            zIndex: 10,
            maxNativeZoom: 7,
            maxZoom: 16,
          }).addTo(map);
        }
      } catch {
        // Radar overlay optional
      }
    })();

    return () => {
      mounted = false;
      cancelClose();
      if (moveTimer) clearTimeout(moveTimer);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.off("moveend", onMoveEnd);
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      airportsGroupRef.current = null;
      markerRef.current = null;
      radarLayerRef.current = null;
      setMapReady(false);
    };
  }, [fetchViewportAirports, cancelClose]);

  // Glide to the selected airport and relabel its beacon whenever new weather arrives.
  useEffect(() => {
    const L = leafletModRef.current;
    const map = mapInstanceRef.current;
    if (!mapReady || !L || !map || !data) return;
    const center: [number, number] = [data.coords?.lat ?? DEFAULT_CENTER[0], data.coords?.lon ?? DEFAULT_CENTER[1]];
    const icao = data.station?.airport?.icao ?? (homeIcao || "KLSE");
    const popup = `<strong>${icao}</strong><br/>${data.stationName ?? "Local Airport"}`;
    selectedIcaoRef.current = icao;

    if (markerRef.current) {
      markerRef.current.setLatLng(center).setIcon(beaconIcon(L, icao)).bindPopup(popup);
      map.flyTo(center, ZOOM, { duration: 0.9 });
    } else {
      markerRef.current = (L.marker(center, { icon: beaconIcon(L, icao) }).bindPopup(popup).addTo(map)) as LeafletMarkerLike;
      map.setView(center, ZOOM);
    }
    // flyTo/setView fire "moveend", which refreshes the station dots for the new area.
  }, [data, mapReady, homeIcao]);

  useEffect(() => {
    if (radarLayerRef.current) {
      radarLayerRef.current.setOpacity(radarOn ? 0.62 : 0);
    }
  }, [radarOn]);

  const metar = data?.station?.wx?.metar ?? null;
  const summary = data?.station && metar ? summarizeMetar(metar, nowSec, data.station.airport) : null;
  const activeCode = data?.station?.airport?.icao ?? (homeIcao || "LOCAL");

  return (
    <div className="liquid-glass relative isolate h-48 w-full overflow-hidden rounded-2xl sm:h-56">
      <div ref={mapContainerRef} className="h-full w-full" />

      {/* Top-left Liquid Glass telemetry HUD */}
      <div className="map-glass pointer-events-none absolute left-2.5 top-2.5 z-[500] flex max-w-[calc(100%-15.5rem)] flex-wrap items-center gap-x-2 gap-y-1 rounded-xl px-2.5 py-1.5 text-xs">
        <span className="inline-flex items-center gap-1 font-mono font-bold text-ink">
          <CloudSun className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
          {activeCode}
        </span>
        {summary && (
          <>
            <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${CATEGORY_STYLES[summary.category]}`}>
              {summary.category}
            </span>
            <span className="font-mono text-ink-2 tabular-nums">{summary.wind} kt</span>
            <span className="font-mono text-ink-2 tabular-nums">{summary.visibility}</span>
          </>
        )}
        {visibleCount > 0 && (
          <span className="font-mono text-[10px] text-ink-3 tabular-nums">
            · {visibleCount} stations
          </span>
        )}
      </div>

      {/* Persistent hover readout card that stays open while hovering marker or card */}
      {hoveredPin && (
        <div
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
          className="map-glass absolute bottom-2.5 left-2.5 z-[550] max-w-[22rem] rounded-xl p-2.5 text-xs text-ink shadow-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-sm font-bold text-ink">{hoveredPin.icao}</span>
            <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${CATEGORY_STYLES[hoveredPin.category]}`}>
              {hoveredPin.category}
            </span>
          </div>
          {hoveredPin.name && <p className="mt-0.5 truncate text-[11px] text-ink-2">{hoveredPin.name}</p>}
          <div className="mt-1.5 grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums text-ink-2">
            <span>W: {hoveredPin.wind}</span>
            <span>V: {hoveredPin.visibility}</span>
            <span>C: {hoveredPin.ceiling}</span>
          </div>
          {hoveredPin.raw && (
            <p className="mt-1.5 break-words rounded bg-black/35 px-1.5 py-1 font-mono text-[10px] leading-snug text-ink-3">
              {hoveredPin.raw}
            </p>
          )}
        </div>
      )}

      {/* Top-right Home ICAO + Radar controls */}
      <div className="absolute right-2.5 top-2.5 z-[500] flex items-center gap-1.5">
        {!showHomeControls ? null : editingHome ? (
          <form onSubmit={handleSaveHome} className="map-glass flex items-center gap-1 rounded-xl px-2 py-1">
            <input
              type="text"
              value={draftIcao}
              onChange={(e) => setDraftIcao(e.target.value.toUpperCase())}
              maxLength={4}
              placeholder="ICAO"
              aria-label="Home airport ICAO"
              className="w-14 bg-transparent font-mono text-xs font-bold uppercase text-ink outline-none"
            />
            <button
              type="submit"
              aria-label="Save home airport"
              className="rounded-lg bg-emerald-400/20 p-1 text-emerald-300 hover:bg-emerald-400/30"
            >
              <Check className="h-3.5 w-3.5" aria-hidden />
            </button>
            {homeIcao && homeIcao !== schoolDefault && (
              <button
                type="button"
                onClick={handleResetAuto}
                title={schoolDefault ? `Back to ${schoolDefault}` : "Reset to auto location"}
                aria-label={schoolDefault ? `Back to the school airport, ${schoolDefault}` : "Reset to auto location"}
                className="rounded-lg p-1 text-ink-3 hover:bg-white/10 hover:text-ink"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftIcao(homeIcao || activeCode);
              setEditingHome(true);
            }}
            className="map-glass inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-mono text-[11px] font-semibold text-ink transition hover:brightness-110"
          >
            <MapPin className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
            Home: {homeIcao || activeCode}
          </button>
        )}

        <button
          type="button"
          onClick={() => setRadarOn((v) => !v)}
          className="map-glass inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-mono text-[11px] font-semibold text-ink transition hover:brightness-110"
        >
          <Radio className={`h-3.5 w-3.5 ${radarOn ? "text-emerald-400" : "text-ink-3"}`} aria-hidden />
          Radar {radarOn ? "ON" : "OFF"}
          <Layers className="h-3 w-3 text-ink-3" aria-hidden />
        </button>
      </div>
    </div>
  );
}
