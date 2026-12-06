// Serializable shapes passed from the server page to client components. No secrets.
export type WeatherReasonLite = { severity: "yellow" | "red"; text: string; source: string; label: string };

export type ReservationLite = {
  id: string;
  flightType: "dual" | "solo" | "ground" | "sim";
  status: "booked" | "checked_in";
  aircraftId: string | null;
  cfiId: string | null;
  studentId: string;
  studentName: string;
  cfiName: string | null;
  tail: string | null;
  departureAirportId: string | null;
  icao: string | null;
  startMs: number;
  endMs: number;
  estimatedTachHours: number | null;
  soloSupervision: boolean;
  notes: string | null;
  weatherFlag: "green" | "yellow" | "red";
  weatherHold: boolean;
  /** From weather_detail; null when the flight has never been evaluated. */
  weatherStatus: "evaluated" | "partial" | "no_data" | null;
  weatherStale: boolean;
  weatherEvaluatedAt: string | null;
  weatherReasons: WeatherReasonLite[];
  weatherNotes: string[];
};

export type AircraftLite = {
  id: string;
  tail: string;
  makeModel: string | null;
  status: "available" | "grounded" | "maintenance";
  groundedReason: string | null;
  isForHire: boolean;
  /** Last meter readings; check-in validates the new ones against these. */
  currentHobbs: number;
  currentTach: number;
  /** next_100hr_tach - current_tach; null when not tracked. */
  hoursTo100: number | null;
  /** Days remaining until due date in school timezone; null when not tracked. */
  daysToAnnual: number | null;
  daysToElt: number | null;
  daysToTransponder: number | null;
};

export type PersonLite = { id: string; name: string; active: boolean };

export type AirportLite = {
  id: string;
  icao: string;
  isHome: boolean;
  runwayHeadings: number[];
  magneticVariationDeg: number;
};

export type DispatchData = {
  date: string; // YYYY-MM-DD in the school's timezone
  timezone: string;
  gridStartMs: number;
  gridEndMs: number;
  startHour: number;
  endHour: number;
  isToday: boolean;
  viewerRole: "admin" | "dispatcher" | "cfi";
  webhookConfigured: boolean;
  airports: AirportLite[];
  aircraft: AircraftLite[];
  cfis: PersonLite[];
  students: PersonLite[];
  reservations: ReservationLite[];
};
