/** Pure parsing helpers for AWC JSON values. No dependencies. */

/** "10+", "6+", "1/4", "1 1/2", "M1/4", 7, "7" -> statute miles. "10+" -> 10. null if unparseable. */
export function parseVisibilitySm(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim().toUpperCase().replace(/^[MP]/, "").replace(/\+$/, "").replace(/SM$/, "").trim();
  if (!s) return null;
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const d = Number(mixed[3]);
    return d === 0 ? null : Number(mixed[1]) + Number(mixed[2]) / d;
  }
  const frac = s.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    const d = Number(frac[2]);
    return d === 0 ? null : Number(frac[1]) / d;
  }
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export type CloudLayer = { cover?: string | null; base?: number | null };

/**
 * Ceiling = lowest BKN / OVC layer, or vertical visibility (OVX / VV).
 * Returns { known, ceilingFt }: known=false when no sky info at all (don't assume unlimited).
 */
export function ceilingFromClouds(
  clouds: CloudLayer[] | null | undefined,
  vertVis?: number | null,
): { known: boolean; ceilingFt: number | null } {
  const layers = Array.isArray(clouds) ? clouds : [];
  const hasVV = typeof vertVis === "number" && Number.isFinite(vertVis);
  if (layers.length === 0 && !hasVV) return { known: false, ceilingFt: null };

  let lowest: number | null = null;
  for (const l of layers) {
    const cover = (l.cover ?? "").toUpperCase();
    if (cover === "BKN" || cover === "OVC") {
      if (typeof l.base === "number") lowest = lowest === null ? l.base : Math.min(lowest, l.base);
    } else if (cover === "OVX" || cover === "VV") {
      const b = typeof l.base === "number" ? l.base : hasVV ? (vertVis as number) : null;
      if (b !== null) lowest = lowest === null ? b : Math.min(lowest, b);
    }
  }
  if (lowest === null && hasVV) lowest = vertVis as number;
  return { known: true, ceilingFt: lowest };
}

/** Wind direction: number 0-360, "VRB", or null. */
export function parseWindDir(v: unknown): number | "VRB" | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    if (v.toUpperCase() === "VRB") return "VRB";
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
