import type { Minimums, StageMinimums } from "./types";

/**
 * PLACEHOLDER stage defaults, used only where a student's own limits (people.max_* columns)
 * are null. These are NOT regulatory values: they are a school-policy decision. Tune per
 * school (or move into a per-location table later).
 */
export const STAGE_DEFAULTS: Record<StageMinimums, Minimums> = {
  pre_solo:     { maxWindKts: 15, maxCrosswindKts: 8,  minCeilingFt: 3000, minVisibilitySm: 5 },
  solo_student: { maxWindKts: 15, maxCrosswindKts: 8,  minCeilingFt: 3000, minVisibilitySm: 5 },
  instrument:   { maxWindKts: 25, maxCrosswindKts: 15, minCeilingFt: 500,  minVisibilitySm: 1 },
  commercial:   { maxWindKts: 30, maxCrosswindKts: 15, minCeilingFt: 1500, minVisibilitySm: 3 },
};

/** How close to a limit counts as "marginal" (yellow). Exceeding the limit is red. */
export const MARGINS = {
  windFraction: 0.8, // yellow at >= 80% of max wind / crosswind
  ceilingFactor: 1.25, // yellow when ceiling < 125% of the minimum
  visibilityFactor: 1.2, // yellow when visibility < 120% of the minimum
} as const;

export type StudentLimits = {
  stage: StageMinimums | null;
  max_wind_kts: number | null;
  max_crosswind_kts: number | null;
  min_ceiling_ft: number | null;
  min_visibility_sm: number | null;
};

/** Student's own numbers win; stage defaults fill gaps; null = that metric isn't limited. */
export function resolveMinimums(s: StudentLimits): Minimums {
  const d = s.stage ? STAGE_DEFAULTS[s.stage] : null;
  return {
    maxWindKts: s.max_wind_kts ?? d?.maxWindKts ?? null,
    maxCrosswindKts: s.max_crosswind_kts ?? d?.maxCrosswindKts ?? null,
    minCeilingFt: s.min_ceiling_ft ?? d?.minCeilingFt ?? null,
    minVisibilitySm: s.min_visibility_sm ?? d?.minVisibilitySm ?? null,
  };
}
