/** Maps Postgres / PostgREST errors to stable codes + user-facing messages. Pure. */

export type DbErrorLike = { code?: string | null; message?: string | null; details?: string | null; hint?: string | null };
export type MappedError = { code: string; message: string };

const CONSTRAINT_MAP: [RegExp, MappedError][] = [
  [/reservations_no_aircraft_overlap/, { code: "AIRCRAFT_CONFLICT", message: "That aircraft is already booked for part of this time." }],
  [/reservations_no_cfi_overlap/, { code: "CFI_CONFLICT", message: "That instructor is already booked for part of this time." }],
  [/reservations_no_student_overlap/, { code: "STUDENT_CONFLICT", message: "That student already has a reservation during this time." }],
  [/reservations_resource_shape/, { code: "INVALID_RESOURCES", message: "That combination of aircraft and instructor isn't valid for this flight type." }],
  [/reservations_time_order/, { code: "INVALID_TIME", message: "End time must be after start time." }],
  [/reservations_flight_needs_estimate/, { code: "ESTIMATE_REQUIRED", message: "Estimated Tach time is required for flights." }],
];

/** Errors raised by our SQL functions/triggers look like "CODE: human message". */
const CODED = /^([A-Z][A-Z0-9_]{2,40}):\s*([\s\S]*)$/;

export function mapDbError(err: DbErrorLike | null | undefined): MappedError {
  const message = err?.message ?? "";
  const haystack = `${message} ${err?.details ?? ""}`;

  const coded = message.match(CODED);
  if (coded) return { code: coded[1], message: coded[2].trim() || coded[1] };

  if (err?.code === "23P01" || err?.code === "23514") {
    const hit = CONSTRAINT_MAP.find(([re]) => re.test(haystack));
    if (hit) return hit[1];
    return err.code === "23P01"
      ? { code: "TIME_CONFLICT", message: "That time conflicts with another reservation." }
      : { code: "INVALID_INPUT", message: "Those values aren't allowed." };
  }
  if (err?.code === "23503") return { code: "INVALID_REFERENCE", message: "One of the selected items doesn't exist for this school." };
  if (err?.code === "23505") return { code: "ALREADY_EXISTS", message: "That already exists." };
  if (err?.code === "42501" || /row-level security/i.test(message)) return { code: "FORBIDDEN", message: "You don't have permission to do that." };
  return { code: "DB_ERROR", message: "Something went wrong. Please try again." };
}
