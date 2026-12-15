// Pure: hours toward the Private Pilot certificate (airplane single-engine, 14 CFR 61.109(a)) and the
// flight-log CSV. Shared by the server, the screens and the tests.

export type FlightEntry = {
  reservationId: string;
  date: string; // YYYY-MM-DD, school-local
  flightType: "dual" | "solo" | "ground" | "sim";
  /** Hobbs time for airplane flights; null for ground/sim. */
  hobbs: number | null;
  /** Instructor time for ground/sim sessions, in hours. */
  instructorHours: number;
  tail: string | null;
  makeModel: string | null;
  departure: string | null;
  cfiName: string | null;
  covered: string[];
  workOn: string | null;
  xc: number;
  night: number;
  instrument: number;
  nightLandings: number;
  toweredLandings: number;
  nightXc100: boolean;
  longSoloXc: boolean;
};

export type PriorTime = {
  total: number; dual: number; solo: number; xcDual: number; nightDual: number; instrument: number; soloXc: number;
  nightLandings: number; toweredLandings: number; nightXc100: boolean; longSoloXc: boolean;
};

export const NO_PRIOR: PriorTime = { total: 0, dual: 0, solo: 0, xcDual: 0, nightDual: 0, instrument: 0, soloXc: 0, nightLandings: 0, toweredLandings: 0, nightXc100: false, longSoloXc: false };

export type Totals = {
  total: number; dual: number; solo: number; xcDual: number; nightDual: number; nightLandings: number; nightXc: number;
  instrument: number; checkridePrep: number; soloXc: number; longSoloXc: number; toweredLandings: number;
  sim: number; ground: number; flights: number;
};

const r1 = (n: number) => Math.round(n * 10) / 10;

/** First day of the month two months before `today`'s month: the start of the checkride-prep window. */
export function prepWindowStart(today: string): string {
  const [y, m] = today.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

const isPrep = (e: FlightEntry) => e.covered.some((c) => /checkride/i.test(c));

export function computeTotals(entries: FlightEntry[], prior: PriorTime, today: string): Totals {
  const t: Totals = {
    total: prior.total, dual: prior.dual, solo: prior.solo, xcDual: prior.xcDual, nightDual: prior.nightDual,
    nightLandings: prior.nightLandings, nightXc: prior.nightXc100 ? 1 : 0, instrument: prior.instrument, checkridePrep: 0,
    soloXc: prior.soloXc, longSoloXc: prior.longSoloXc ? 1 : 0, toweredLandings: prior.toweredLandings, sim: 0, ground: 0, flights: 0,
  };
  const since = prepWindowStart(today);
  for (const e of entries) {
    if (e.flightType === "sim") { t.sim += e.instructorHours; continue; }
    if (e.flightType === "ground") { t.ground += e.instructorHours; continue; }
    const h = e.hobbs ?? 0;
    if (h <= 0) continue;
    t.flights += 1;
    t.total += h;
    if (e.flightType === "dual") {
      t.dual += h;
      t.xcDual += e.xc;
      t.nightDual += e.night;
      t.nightLandings += e.nightLandings;
      if (e.nightXc100) t.nightXc += 1;
      t.instrument += e.instrument;
      if (isPrep(e) && e.date >= since) t.checkridePrep += h;
    } else {
      t.solo += h;
      t.soloXc += e.xc;
      t.toweredLandings += e.toweredLandings;
      if (e.longSoloXc) t.longSoloXc += 1;
    }
  }
  for (const k of ["total", "dual", "solo", "xcDual", "nightDual", "instrument", "checkridePrep", "soloXc", "sim", "ground"] as const) t[k] = r1(t[k]);
  return t;
}

export type Requirement = { key: keyof Totals; label: string; need: number; unit: "hr" | "landings" | "flight"; group: "Totals" | "Dual training" | "Solo"; note?: string };

/** 14 CFR 61.109(a): private pilot, airplane single-engine. */
export const PPL_ASEL: Requirement[] = [
  { key: "total", label: "Total flight time", need: 40, unit: "hr", group: "Totals" },
  { key: "dual", label: "Flight training with an instructor", need: 20, unit: "hr", group: "Totals" },
  { key: "solo", label: "Solo", need: 10, unit: "hr", group: "Totals" },
  { key: "xcDual", label: "Cross-country training", need: 3, unit: "hr", group: "Dual training" },
  { key: "nightDual", label: "Night training", need: 3, unit: "hr", group: "Dual training" },
  { key: "nightXc", label: "Night cross-country over 100 nm", need: 1, unit: "flight", group: "Dual training" },
  { key: "nightLandings", label: "Night full-stop landings", need: 10, unit: "landings", group: "Dual training" },
  { key: "instrument", label: "Instrument training", need: 3, unit: "hr", group: "Dual training" },
  { key: "checkridePrep", label: "Checkride prep (last 2 calendar months)", need: 3, unit: "hr", group: "Dual training", note: "Lessons marked \"Checkride prep\". Must fall within 2 calendar months before the test month." },
  { key: "soloXc", label: "Solo cross-country", need: 5, unit: "hr", group: "Solo" },
  { key: "longSoloXc", label: "Long solo cross-country (150 nm, 3 stops)", need: 1, unit: "flight", group: "Solo" },
  { key: "toweredLandings", label: "Full-stop landings at a towered airport", need: 3, unit: "landings", group: "Solo" },
];

export type ProgressItem = Requirement & { have: number; done: boolean; pct: number };

export function progress(t: Totals, reqs: Requirement[] = PPL_ASEL): { items: ProgressItem[]; met: number; pct: number } {
  const items = reqs.map((q) => {
    const have = t[q.key];
    return { ...q, have, done: have >= q.need, pct: Math.min(100, Math.round((have / q.need) * 100)) };
  });
  // Overall: average of each requirement's completion, so 40 hours alone doesn't read as "done".
  const pct = Math.round(items.reduce((s, i) => s + i.pct, 0) / items.length);
  return { items, met: items.filter((i) => i.done).length, pct };
}

const csvCell = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s;
};
const hr = (n: number) => (n > 0 ? n.toFixed(1) : "");

export const CSV_COLUMNS = ["Date", "Aircraft ID", "Aircraft Type", "From", "Total Time", "Dual Received", "Solo", "Cross Country", "Night", "Simulated Instrument", "Simulator", "Night Full-Stop Landings", "Towered Full-Stop Landings", "Instructor", "Remarks"];

/** Flight log as CSV (oldest first), with column names most logbook apps can map on import. */
export function flightLogCsv(entries: FlightEntry[]): string {
  const rows = entries
    .filter((e) => (e.flightType === "dual" || e.flightType === "solo" ? (e.hobbs ?? 0) > 0 : e.flightType === "sim" && e.instructorHours > 0))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => {
      const air = e.flightType === "dual" || e.flightType === "solo";
      const h = air ? e.hobbs ?? 0 : 0;
      const remarks = [e.covered.length ? e.covered.join(", ") : null, e.workOn ? `Work on: ${e.workOn}` : null, e.longSoloXc ? "Long solo XC" : null, e.nightXc100 ? "Night XC over 100 nm" : null].filter(Boolean).join(". ");
      return [
        e.date, air ? e.tail : "", air ? e.makeModel : "", e.departure, hr(h), e.flightType === "dual" ? hr(h) : "", e.flightType === "solo" ? hr(h) : "",
        hr(e.xc), hr(e.night), hr(e.instrument), e.flightType === "sim" ? hr(e.instructorHours) : "", e.nightLandings || "", e.toweredLandings || "", e.cfiName, remarks,
      ].map(csvCell).join(",");
    });
  return [CSV_COLUMNS.join(","), ...rows].join("\r\n") + "\r\n";
}

export type TrainingGoal = "ppl_asel" | "none";
export const TRAINING_GOALS: { goal: TrainingGoal; label: string }[] = [
  { goal: "ppl_asel", label: "Private Pilot" },
  { goal: "none", label: "Not tracking (renter or already certificated)" },
];

export const CERTIFICATES = [
  { key: "student", label: "Student" }, { key: "sport", label: "Sport" }, { key: "recreational", label: "Recreational" },
  { key: "private", label: "Private" }, { key: "instrument", label: "Instrument" }, { key: "commercial", label: "Commercial" },
  { key: "atp", label: "ATP" }, { key: "cfi", label: "CFI" }, { key: "cfii", label: "CFII" }, { key: "mei", label: "MEI" },
] as const;
export type CertificateKey = (typeof CERTIFICATES)[number]["key"];
export const CERT_KEYS = CERTIFICATES.map((c) => c.key) as [CertificateKey, ...CertificateKey[]];
export const certLabel = (k: string) => CERTIFICATES.find((c) => c.key === k)?.label ?? k;
