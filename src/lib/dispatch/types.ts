import type { Debrief } from "@/lib/training/debrief";
import type { FlightTimeRecord } from "@/lib/training/progress-load";

// Serializable shapes passed from the server page to client components. No secrets.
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
  /** Set by staff with the manual "weather hold" action. */
  weatherHold: boolean;
  /** Solo flights only: endorsement/medical problem for the flight's date. block = expired (not legal to fly solo). */
  soloAlert?: { block: boolean; text: string } | null;
  /** Checked-in flights: this flight's lesson notes, if written. */
  debrief?: Debrief | null;
  /** Booked flights: the student's notes from their previous lesson ("Last time"). */
  lastLesson?: Debrief | null;
  /** Checked-in airplane flights: cross-country/night/instrument time and landings, if entered. */
  flightTime?: FlightTimeRecord | null;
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
  /** Billing (null/defaults until the school sets rates). */
  hourlyRateCents: number | null;
  billingBasis: "hobbs" | "tach";
  fuelBilling: "wet" | "dry";
  fuelPriceCentsPerGal: number | null;
};

/** Instructors also carry their billing rates (null when not set). */
export type PersonLite = { id: string; name: string; active: boolean; flightRateCents?: number | null; groundRateCents?: number | null };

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
  /** Instructor id → busy times from their linked outside calendar (no details). */
  cfiBusy?: Record<string, { startMs: number; endMs: number }[]>;
};
