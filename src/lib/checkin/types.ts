// Serializable description of one flight to check in. Built on the server, rendered on any role's screen.
export type CheckInTarget = {
  reservationId: string;
  flightType: "dual" | "solo" | "ground" | "sim";
  studentName: string;
  cfiName: string | null;
  tail: string | null;
  /** null for ground/sim (no meters). */
  aircraft: { id: string; currentHobbs: number; currentTach: number } | null;
  startMs: number;
  endMs: number;
  estimatedTachHours: number | null;
};
