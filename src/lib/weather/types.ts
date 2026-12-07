// Pure types: safe to import from client components (no secrets, no server-only).

export type WeatherFlag = "green" | "yellow" | "red";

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

