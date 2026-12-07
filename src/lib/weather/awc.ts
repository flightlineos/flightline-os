import { z } from "zod";
import { ceilingFromClouds, num, parseVisibilitySm, parseWindDir } from "./units";
import type { Metar, Taf, TafGroup } from "./types";

// AWC JSON is loosely typed (visib may be "10+" or a number, wdir may be "VRB", etc.),
// so every field is optional/lenient and we normalize afterwards.
const Cloud = z.object({ cover: z.string().nullish(), base: z.number().nullish() }).passthrough();

const MetarRaw = z
  .object({
    icaoId: z.string(),
    obsTime: z.number().nullish(),
    rawOb: z.string().nullish(),
    wdir: z.union([z.number(), z.string()]).nullish(),
    wspd: z.number().nullish(),
    wgst: z.number().nullish(),
    visib: z.union([z.number(), z.string()]).nullish(),
    clouds: z.array(Cloud).nullish(),
    cover: z.string().nullish(),
    vertVis: z.number().nullish(),
    wxString: z.string().nullish(),
  })
  .passthrough();

const TafGroupRaw = z
  .object({
    timeFrom: z.number(),
    timeTo: z.number(),
    timeBec: z.number().nullish(),
    fcstChange: z.string().nullish(),
    probability: z.number().nullish(),
    wdir: z.union([z.number(), z.string()]).nullish(),
    wspd: z.number().nullish(),
    wgst: z.number().nullish(),
    visib: z.union([z.number(), z.string()]).nullish(),
    clouds: z.array(Cloud).nullish(),
    vertVis: z.number().nullish(),
    wxString: z.string().nullish(),
  })
  .passthrough();

const TafRaw = z
  .object({
    icaoId: z.string(),
    issueTime: z.string().nullish(),
    validTimeFrom: z.number().nullish(),
    validTimeTo: z.number().nullish(),
    rawTAF: z.string().nullish(),
    fcsts: z.array(TafGroupRaw).nullish(),
  })
  .passthrough();

/** Parse an AWC `format=json` METAR array body. Invalid entries are skipped, not fatal. */
export function normalizeMetars(body: unknown): Metar[] {
  if (!Array.isArray(body)) return [];
  const out: Metar[] = [];
  for (const item of body) {
    const p = MetarRaw.safeParse(item);
    if (!p.success || !p.data.obsTime) continue;
    const m = p.data;
    const sky = ceilingFromClouds(m.clouds as { cover?: string; base?: number }[] | undefined, m.vertVis, m.cover);
    out.push({
      icao: m.icaoId.toUpperCase(),
      obsTime: m.obsTime as number,
      raw: m.rawOb ?? null,
      cond: {
        wdir: parseWindDir(m.wdir),
        wspd: num(m.wspd),
        wgst: num(m.wgst),
        visibSm: parseVisibilitySm(m.visib),
        ceilingFt: sky.ceilingFt,
        ceilingKnown: sky.known,
        wx: m.wxString ?? "",
      },
    });
  }
  return out;
}

function normChange(v: string | null | undefined): TafGroup["fcstChange"] {
  const s = (v ?? "").toUpperCase();
  if (s === "FM" || s === "BECMG" || s === "TEMPO") return s;
  if (s.startsWith("PROB")) return "PROB";
  return null;
}

/** Parse an AWC `format=json` TAF array body. */
export function normalizeTafs(body: unknown): Taf[] {
  if (!Array.isArray(body)) return [];
  const out: Taf[] = [];
  for (const item of body) {
    const p = TafRaw.safeParse(item);
    if (!p.success || !p.data.fcsts?.length) continue;
    const t = p.data;
    const groups: TafGroup[] = t.fcsts!.map((g) => {
      const sky = ceilingFromClouds(g.clouds as { cover?: string; base?: number }[] | undefined, g.vertVis);
      const cond: TafGroup["cond"] = {};
      const wdir = parseWindDir(g.wdir);
      if (wdir !== null || g.wspd != null) {
        cond.wdir = wdir;
        cond.wspd = num(g.wspd);
        cond.wgst = num(g.wgst);
      }
      const vis = parseVisibilitySm(g.visib);
      if (vis !== null) cond.visibSm = vis;
      if (sky.known) {
        cond.ceilingFt = sky.ceilingFt;
        cond.ceilingKnown = true;
      }
      if (g.wxString) cond.wx = g.wxString;
      return {
        fcstChange: normChange(g.fcstChange),
        probability: num(g.probability),
        timeFrom: g.timeFrom,
        timeTo: g.timeTo,
        timeBec: num(g.timeBec),
        cond,
      };
    });
    groups.sort((a, b) => a.timeFrom - b.timeFrom);
    out.push({
      icao: t.icaoId.toUpperCase(),
      issueTime: t.issueTime ?? null,
      validFrom: t.validTimeFrom ?? groups[0].timeFrom,
      validTo: t.validTimeTo ?? groups[groups.length - 1].timeTo,
      raw: t.rawTAF ?? null,
      groups,
    });
  }
  return out;
}
