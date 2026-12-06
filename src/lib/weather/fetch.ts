import "server-only";
import { z } from "zod";
import { env } from "@/lib/env";
import { normalizeMetars, normalizeTafs } from "./awc";
import type { Metar, Taf } from "./types";

const AWC_BASE = "https://aviationweather.gov/api/data";
const TIMEOUT_MS = 8000;
const Icaos = z.array(z.string().regex(/^[A-Z0-9]{3,4}$/)).min(1).max(40);

async function getJson(path: "metar" | "taf", ids: string[]): Promise<unknown> {
  const url = `${AWC_BASE}/${path}?ids=${encodeURIComponent(ids.join(","))}&format=json`;
  const res = await fetch(url, {
    headers: { "User-Agent": `FlightLineOS/1.0 (${env().APP_URL})`, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store", // our own weather_cache is the cache; don't stack Next's data cache on top
  });
  if (res.status === 204) return []; // AWC returns 204 when no stations matched
  if (!res.ok) throw new Error(`AWC ${path} HTTP ${res.status}`);
  const text = await res.text();
  return text.trim() ? JSON.parse(text) : [];
}

/** One batched METAR call + one batched TAF call for any number of stations. Throws on network/HTTP errors. */
export async function fetchAwc(icaos: string[]): Promise<{ metars: Metar[]; tafs: Taf[] }> {
  const ids = Icaos.parse([...new Set(icaos.map((i) => i.toUpperCase()))]);
  const [m, t] = await Promise.all([getJson("metar", ids), getJson("taf", ids)]);
  return { metars: normalizeMetars(m), tafs: normalizeTafs(t) };
}
