// Pure helpers for the student booking screen. Availability comes from the student_availability() RPC, which
// returns resource + time only (never other students' identities). The database exclusion constraints remain
// the source of truth; this just greys out what is obviously taken.
export type BusySlot = { aircraftId: string | null; cfiId: string | null; startMs: number; endMs: number };

export const DURATION_OPTIONS = [60, 90, 120, 150, 180] as const;

export const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) => aStart < bEnd && aEnd > bStart;

export function busyResources(busy: BusySlot[], startMs: number, endMs: number): { aircraft: Set<string>; cfis: Set<string> } {
  const aircraft = new Set<string>();
  const cfis = new Set<string>();
  for (const b of busy) {
    if (!overlaps(startMs, endMs, b.startMs, b.endMs)) continue;
    if (b.aircraftId) aircraft.add(b.aircraftId);
    if (b.cfiId) cfis.add(b.cfiId);
  }
  return { aircraft, cfis };
}

/** Estimated Tach defaults to the booked duration, to 0.1 h. */
export const estimateHours = (durationMin: number) => Math.round((durationMin / 60) * 10) / 10;
