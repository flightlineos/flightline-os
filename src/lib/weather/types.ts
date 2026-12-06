// Pure types: safe to import from client components (no secrets, no server-only).

export type WeatherFlag = "green" | "yellow" | "red";
export type StageMinimums = "pre_solo" | "solo_student" | "instrument" | "commercial";

/** One snapshot of conditions, from a METAR or a resolved TAF period. */
export type Conditions = {
  /** Degrees TRUE (as reported). "VRB" or null = unknown/variable. */
  wdir: number | "VRB" | null;
  wspd: number | null; // kt
  wgst: number | null; // kt
  /** Statute miles. null = not reported/forecast. */
  visibSm: number | null;
  /** Lowest BKN/OVC/VV in ft AGL. null = no ceiling (only meaningful when ceilingKnown). */
  ceilingFt: number | null;
  /** true when the sky condition was actually reported/forecast (so null ceiling = unlimited). */
  ceilingKnown: boolean;
  /** Present-weather string, e.g. "-RA BR", "TS", "VCTS". */
  wx: string;
};

export type Metar = {
  icao: string;
  obsTime: number; // unix seconds
  raw: string | null;
  cond: Conditions;
};

export type TafGroup = {
  fcstChange: "FM" | "BECMG" | "TEMPO" | "PROB" | null;
  probability: number | null;
  timeFrom: number; // unix seconds
  timeTo: number;
  timeBec: number | null;
  cond: Partial<Conditions> & { cloudsGiven?: boolean };
};

export type Taf = {
  icao: string;
  issueTime: string | null;
  validFrom: number;
  validTo: number;
  raw: string | null;
  groups: TafGroup[];
};

/** Resolved forecast interval. tentative = TEMPO / PROB (possible, not prevailing). */
export type TafSegment = {
  from: number;
  to: number;
  cond: Conditions;
  tentative: boolean;
  label: string; // "FM", "BECMG", "TEMPO", "PROB40"...
};

export type Minimums = {
  maxWindKts: number | null;
  maxCrosswindKts: number | null;
  minCeilingFt: number | null;
  minVisibilitySm: number | null;
};

export type Metric = "wind" | "crosswind" | "ceiling" | "visibility" | "weather";

export type Reason = {
  metric: Metric;
  severity: WeatherFlag;
  source: "METAR" | "TAF";
  label: string; // "METAR" | "FM" | "TEMPO"...
  value: number | string | null;
  limit: number | null;
  /** Human text for the dispatch grid tooltip. */
  text: string;
  validFrom?: number;
  validTo?: number;
};

export type Evaluation = {
  /** null when no usable weather covers the window (do NOT treat as green). */
  flag: WeatherFlag | null;
  status: "evaluated" | "partial" | "no_data";
  reasons: Reason[]; // every yellow/red reason, worst first
  minimums: Minimums;
  runwayHeadingMag: number;
  magneticVariationDeg: number;
  evaluatedAt: string; // ISO
  notes: string[];
};
