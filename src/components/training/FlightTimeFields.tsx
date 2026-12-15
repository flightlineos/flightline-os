"use client";

import type { FlightTimeRecord } from "@/lib/training/progress-load";

export type FlightTimeDraft = { xc: string; night: string; instrument: string; nightLandings: string; toweredLandings: string; nightXc100: boolean; longSoloXc: boolean };

export function draftFrom(t: FlightTimeRecord | null | undefined): FlightTimeDraft {
  const h = (v: number | undefined) => (v ? v.toFixed(1) : "");
  const c = (v: number | undefined) => (v ? String(v) : "");
  return { xc: h(t?.xc), night: h(t?.night), instrument: h(t?.instrument), nightLandings: c(t?.nightLandings), toweredLandings: c(t?.toweredLandings), nightXc100: !!t?.nightXc100, longSoloXc: !!t?.longSoloXc };
}

export const isBlank = (d: FlightTimeDraft) => !d.xc && !d.night && !d.instrument && !d.nightLandings && !d.toweredLandings && !d.nightXc100 && !d.longSoloXc;

/** Parsed numbers for the server, or an error message for the first bad field. */
export function parseDraft(d: FlightTimeDraft): { ok: true; value: Omit<FlightTimeRecord, never> } | { ok: false; message: string } {
  const hr = (s: string, name: string) => {
    if (!s.trim()) return 0;
    if (!/^\d{1,2}(\.\d)?$/.test(s.trim())) throw new Error(`${name}: enter hours like 1.3`);
    return Number(s);
  };
  const ct = (s: string, name: string) => {
    if (!s.trim()) return 0;
    if (!/^\d{1,2}$/.test(s.trim())) throw new Error(`${name}: enter a whole number`);
    return Number(s);
  };
  try {
    return { ok: true, value: { xc: hr(d.xc, "Cross-country"), night: hr(d.night, "Night"), instrument: hr(d.instrument, "Instrument"), nightLandings: ct(d.nightLandings, "Night landings"), toweredLandings: ct(d.toweredLandings, "Towered landings"), nightXc100: d.nightXc100, longSoloXc: d.longSoloXc } };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

const small = "h-11 w-full rounded-lg border border-line bg-panel px-2 font-mono text-base text-ink";
const lbl = "mb-1 block text-xs font-medium text-ink-2";

/** The parts of a flight the Hobbs can't tell: cross-country, night, instrument, landings. */
export default function FlightTimeFields({ id, solo, d, onChange }: { id: string; solo: boolean; d: FlightTimeDraft; onChange: (d: FlightTimeDraft) => void }) {
  const set = (patch: Partial<FlightTimeDraft>) => onChange({ ...d, ...patch });
  const num = (key: keyof FlightTimeDraft, label: string, mode: "decimal" | "numeric" = "decimal") => (
    <div>
      <label htmlFor={`${key}-${id}`} className={lbl}>{label}</label>
      <input id={`${key}-${id}`} inputMode={mode} autoComplete="off" placeholder={mode === "decimal" ? "0.0" : "0"} value={d[key] as string} onChange={(e) => set({ [key]: e.target.value } as Partial<FlightTimeDraft>)} className={small} />
    </div>
  );
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        {num("xc", "Cross-country hr")}
        {solo ? num("toweredLandings", "Towered full-stop ldg", "numeric") : num("night", "Night hr")}
        {!solo && num("instrument", "Sim. instrument hr")}
      </div>
      {!solo && <div className="grid grid-cols-3 gap-2">{num("nightLandings", "Night full-stop ldg", "numeric")}</div>}
      <label className="flex min-h-[40px] items-center gap-2 text-sm text-ink">
        <input type="checkbox" className="h-5 w-5 accent-emerald-500" checked={solo ? d.longSoloXc : d.nightXc100} onChange={(e) => set(solo ? { longSoloXc: e.target.checked } : { nightXc100: e.target.checked })} />
        {solo ? "Long solo cross-country (150 nm, full-stop landings at 3 points, one leg over 50 nm)" : "Night cross-country over 100 nm total"}
      </label>
    </div>
  );
}
