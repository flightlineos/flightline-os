// Pure Hobbs/Tach helpers for the check-in form. The database re-validates everything; this is for instant feedback.
export type MeterCheck = { ok: true; value: number; delta: number } | { ok: false; message: string };

/** Parse "1234.5" (also "1234,5"); one decimal place, like the meters. */
export function parseMeter(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  if (!/^\d{1,5}(\.\d)?$/.test(s)) return null;
  return Number(s);
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

export function checkMeter(label: "Hobbs" | "Tach", raw: string, start: number): MeterCheck {
  if (raw.trim() === "") return { ok: false, message: `Enter the ${label} reading` };
  const v = parseMeter(raw);
  if (v === null) return { ok: false, message: `${label} must be a number with one decimal, like ${start.toFixed(1)}` };
  if (v < start) return { ok: false, message: `${label} can't be lower than the aircraft's last reading (${start.toFixed(1)})` };
  const delta = round1(v - start);
  if (delta > 24) return { ok: false, message: `That is ${delta.toFixed(1)} hours since the last reading. Check the number.` };
  return { ok: true, value: v, delta };
}

/** A big gap between Hobbs and Tach time usually means a typo; warn but do not block. */
export function meterMismatchWarning(hobbsDelta: number, tachDelta: number): string | null {
  if (hobbsDelta === 0 && tachDelta === 0) return null;
  if (tachDelta > hobbsDelta + 0.1) return "Tach time is higher than Hobbs time. Double-check both readings.";
  if (hobbsDelta > 0 && tachDelta < hobbsDelta * 0.4) return "Tach time is much lower than Hobbs time. Double-check both readings.";
  return null;
}
