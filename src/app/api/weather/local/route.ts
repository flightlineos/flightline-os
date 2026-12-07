import { NextResponse } from "next/server";
import { flightCategory, windText } from "@/lib/weather/category";
import { CLEAR_SKY_COVERS } from "@/lib/weather/units";
import type { Conditions, Metar, Taf } from "@/lib/weather/types";
import type { StationView } from "@/components/dispatch/WeatherBarView";

type AwcMetar = {
  icaoId?: string;
  name?: string;
  lat?: number;
  lon?: number;
  obsTime?: number;
  wdir?: number | string | null;
  wspd?: number | null;
  wgst?: number | null;
  visib?: number | string | null;
  clouds?: Array<{ cover?: string; base?: number | null }>;
  cover?: string;
  wxString?: string | null;
  rawOb?: string | null;
};

type AwcStationInfo = {
  icaoId?: string;
  site?: string;
  lat?: number;
  lon?: number;
};

type AwcTaf = {
  icaoId?: string;
  issueTime?: string | null;
  validTimeFrom?: number;
  validTimeTo?: number;
  rawTAF?: string | null;
};

export type MapAirportPin = {
  icao: string;
  name: string | null;
  lat: number;
  lon: number;
  category: "VFR" | "MVFR" | "IFR" | "LIFR" | "UNKNOWN";
  wind: string;
  visibility: string;
  ceiling: string;
  raw: string | null;
};

function haversineNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 3440.065 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseVisib(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const n = Number(v.replace("+", "").trim());
  return Number.isFinite(n) ? n : null;
}

function parseCeiling(clouds?: Array<{ cover?: string; base?: number | null }>, reportedCover?: string): {
  ceilingFt: number | null;
  ceilingKnown: boolean;
} {
  if (!Array.isArray(clouds) || clouds.length === 0) {
    return { ceilingFt: null, ceilingKnown: CLEAR_SKY_COVERS.has((reportedCover ?? "").toUpperCase()) };
  }
  const ceilingCovers = new Set(["BKN", "OVC", "VV"]);
  let lowest: number | null = null;
  for (const layer of clouds) {
    if (layer.cover && ceilingCovers.has(layer.cover.toUpperCase()) && typeof layer.base === "number") {
      if (lowest === null || layer.base < lowest) lowest = layer.base;
    }
  }
  return { ceilingFt: lowest, ceilingKnown: true };
}

function toConditions(m: AwcMetar): Conditions {
  const { ceilingFt, ceilingKnown } = parseCeiling(m.clouds, m.cover);
  let wdir: number | "VRB" | null = null;
  if (m.wdir === "VRB") wdir = "VRB";
  else if (typeof m.wdir === "number" && Number.isFinite(m.wdir)) wdir = m.wdir;

  return {
    wdir,
    wspd: typeof m.wspd === "number" ? m.wspd : null,
    wgst: typeof m.wgst === "number" ? m.wgst : null,
    visibSm: parseVisib(m.visib),
    ceilingFt,
    ceilingKnown,
    wx: m.wxString ?? "",
  };
}

function toMapPin(m: AwcMetar): MapAirportPin | null {
  if (!m.icaoId || typeof m.lat !== "number" || typeof m.lon !== "number") return null;
  const cond = toConditions(m);
  const cat = flightCategory(cond.visibSm, cond.ceilingKnown ? cond.ceilingFt : null);
  const w = windText(cond);
  return {
    icao: m.icaoId.toUpperCase(),
    name: m.name ?? null,
    lat: m.lat,
    lon: m.lon,
    category: cat,
    wind: w === "—" ? "—" : `${w} kt`,
    visibility: cond.visibSm === null ? "—" : `${cond.visibSm} SM`,
    ceiling: !cond.ceilingKnown ? "—" : cond.ceilingFt === null ? "Unlimited" : `${cond.ceilingFt.toLocaleString("en-US")} ft`,
    raw: m.rawOb ?? null,
  };
}

function parseClampedBbox(rawBbox: string | null): string | null {
  if (!rawBbox) return null;
  const parts = rawBbox.split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  let [minLat, minLon, maxLat, maxLon] = parts;
  minLat = Math.max(-85, Math.min(85, minLat));
  maxLat = Math.max(-85, Math.min(85, maxLat));
  minLon = Math.max(-180, Math.min(180, minLon));
  maxLon = Math.max(-180, Math.min(180, maxLon));
  if (maxLat - minLat > 8) {
    const midLat = (minLat + maxLat) / 2;
    minLat = midLat - 4;
    maxLat = midLat + 4;
  }
  if (maxLon - minLon > 12) {
    const midLon = (minLon + maxLon) / 2;
    minLon = midLon - 6;
    maxLon = midLon + 6;
  }
  return `${minLat.toFixed(3)},${minLon.toFixed(3)},${maxLat.toFixed(3)},${maxLon.toFixed(3)}`;
}

async function resolveApproxCoords(req: Request): Promise<{ lat: number; lon: number } | null> {
  const h = req.headers;
  const headerLat = Number(h.get("x-vercel-ip-latitude") ?? h.get("cf-iplatitude"));
  const headerLon = Number(h.get("x-vercel-ip-longitude") ?? h.get("cf-iplongitude"));
  if (Number.isFinite(headerLat) && Number.isFinite(headerLon) && (headerLat !== 0 || headerLon !== 0)) {
    return { lat: headerLat, lon: headerLon };
  }

  try {
    const ipRes = await fetch("https://ipapi.co/json/", {
      headers: { "User-Agent": "FlightLineOS/1.0" },
      next: { revalidate: 1800 },
    });
    if (ipRes.ok) {
      const geo = (await ipRes.json()) as { latitude?: number; longitude?: number };
      if (typeof geo.latitude === "number" && typeof geo.longitude === "number") {
        return { lat: geo.latitude, lon: geo.longitude };
      }
    }
  } catch {
    // Fall through to default station
  }

  return null;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const clampedBbox = parseClampedBbox(searchParams.get("bbox"));
  const requestedIcao = (searchParams.get("icao") || "").trim().toUpperCase();
  const fallbackIcao = (searchParams.get("fallback") || "KLSE").toUpperCase();
  const headers = { "User-Agent": "FlightLineOS/1.0 (dispatch-efb)" };

  try {
    // Viewport-only fast path for panning/zooming around the map
    if (clampedBbox && !requestedIcao) {
      const res = await fetch(
        `https://aviationweather.gov/api/data/metar?bbox=${clampedBbox}&format=json`,
        { headers, next: { revalidate: 180 } }
      );
      if (!res.ok) {
        return NextResponse.json({ stations: [] });
      }
      const rawList = (await res.json()) as AwcMetar[];
      const dedup = new Map<string, MapAirportPin>();
      if (Array.isArray(rawList)) {
        for (const m of rawList) {
          const pin = toMapPin(m);
          if (pin && !dedup.has(pin.icao)) {
            dedup.set(pin.icao, pin);
          }
        }
      }
      return NextResponse.json({ stations: Array.from(dedup.values()).slice(0, 120) });
    }

    let metars: AwcMetar[] = [];
    let bestDist: number | null = null;
    let fallbackCoords: { lat: number; lon: number } | null = null;
    let fallbackSiteName: string | null = null;

    if (requestedIcao) {
      const [metarRes, infoRes] = await Promise.all([
        fetch(`https://aviationweather.gov/api/data/metar?ids=${encodeURIComponent(requestedIcao)}&format=json`, {
          headers,
          next: { revalidate: 300 },
        }),
        fetch(`https://aviationweather.gov/api/data/stationinfo?ids=${encodeURIComponent(requestedIcao)}&format=json`, {
          headers,
          next: { revalidate: 3600 },
        }),
      ]);

      if (metarRes.ok) {
        const data = await metarRes.json();
        if (Array.isArray(data)) metars = data;
      }
      if (infoRes.ok) {
        const infoData = (await infoRes.json()) as AwcStationInfo[];
        const st = Array.isArray(infoData) ? infoData[0] : undefined;
        if (st && typeof st.lat === "number" && typeof st.lon === "number") {
          fallbackCoords = { lat: st.lat, lon: st.lon };
          fallbackSiteName = st.site ?? null;
        }
      }
      bestDist = 0;
    } else {
      const coords = await resolveApproxCoords(req);
      if (coords) {
        const delta = 0.6;
        const bbox = `${(coords.lat - delta).toFixed(3)},${(coords.lon - delta).toFixed(3)},${(coords.lat + delta).toFixed(3)},${(coords.lon + delta).toFixed(3)}`;
        const res = await fetch(
          `https://aviationweather.gov/api/data/metar?bbox=${bbox}&format=json`,
          { headers, next: { revalidate: 300 } }
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) metars = data;
        }
      }

      if (metars.length === 0) {
        const res = await fetch(
          `https://aviationweather.gov/api/data/metar?ids=${encodeURIComponent(fallbackIcao)}&format=json`,
          { headers, next: { revalidate: 300 } }
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) metars = data;
        }
      }

      if (coords && metars.length > 0) {
        let best = metars[0];
        let minD = Infinity;
        for (const m of metars) {
          if (!m.icaoId || typeof m.lat !== "number" || typeof m.lon !== "number") continue;
          const d = haversineNm(coords.lat, coords.lon, m.lat, m.lon);
          if (d < minD) {
            best = m;
            minD = d;
          }
        }
        metars = [best];
        bestDist = Number.isFinite(minD) ? Math.round(minD * 10) / 10 : null;
      }
    }

    const best = metars[0] ?? null;
    const icao = (best?.icaoId ?? (requestedIcao || fallbackIcao)).toUpperCase();

    if (!best && !fallbackCoords) {
      return NextResponse.json({ station: null, distanceNm: null, stations: [] });
    }

    let taf: Taf | null = null;
    try {
      const tafRes = await fetch(
        `https://aviationweather.gov/api/data/taf?ids=${encodeURIComponent(icao)}&format=json`,
        { headers, next: { revalidate: 300 } }
      );
      if (tafRes.ok) {
        const tafs = (await tafRes.json()) as AwcTaf[];
        const t = Array.isArray(tafs) ? tafs[0] : undefined;
        if (t) {
          taf = {
            icao,
            issueTime: t.issueTime ?? null,
            validFrom: t.validTimeFrom ?? Math.floor(Date.now() / 1000),
            validTo: t.validTimeTo ?? Math.floor(Date.now() / 1000) + 86400,
            raw: t.rawTAF ?? null,
            groups: [],
          };
        }
      }
    } catch {
      // TAF optional
    }

    const metar: Metar | null = best
      ? {
          icao,
          obsTime: typeof best.obsTime === "number" ? best.obsTime : Math.floor(Date.now() / 1000),
          raw: best.rawOb ?? null,
          cond: toConditions(best),
        }
      : null;

    const lat = typeof best?.lat === "number" ? best.lat : fallbackCoords?.lat ?? 43.879;
    const lon = typeof best?.lon === "number" ? best.lon : fallbackCoords?.lon ?? -91.256;

    const station: StationView = {
      airport: {
        id: `local-${icao}`,
        icao,
        isHome: true,
        runwayHeadings: [],
        magneticVariationDeg: 0,
      },
      wx: {
        metar,
        taf,
        fetchedAt: new Date().toISOString(),
        stale: false,
      },
    };

    const initialPin = best ? toMapPin(best) : null;

    return NextResponse.json({
      station,
      stationName: best?.name ?? fallbackSiteName ?? null,
      distanceNm: bestDist,
      coords: { lat, lon },
      stations: initialPin ? [initialPin] : [],
    });
  } catch {
    return NextResponse.json({ error: "Failed to reach aviationweather.gov" }, { status: 502 });
  }
}
