import { z } from "zod";

// Pure (no server-only) so client forms can reuse the same rules for instant feedback.
const uuid = z.string().uuid();
const iso = z.string().datetime({ offset: true });
const tenth = (n: number) => Math.abs(n * 10 - Math.round(n * 10)) < 1e-6; // meter readings are 0.1 hr
const hours = z.number().positive().max(24);

export const FlightType = z.enum(["dual", "solo", "ground", "sim"]);

const BookBase = z.object({
  flightType: FlightType,
  aircraftId: uuid.nullish(),
  cfiId: uuid.nullish(),
  /** Staff must supply it; ignored for students (always themselves). */
  studentId: uuid.optional(),
  soloSupervision: z.boolean().default(false),
  departureAirportId: uuid.nullish(),
  startTime: iso,
  endTime: iso,
  estimatedTachHours: hours.nullish(),
  notes: z.string().trim().max(2000).nullish(),
});

/** Mirrors the reservations_resource_shape / time CHECK constraints so users get field-level errors. */
export const BookInput = BookBase.superRefine((v, ctx) => {
  const bad = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  const hasAc = !!v.aircraftId;
  const hasCfi = !!v.cfiId;
  if (v.flightType === "dual") {
    if (!hasAc) bad("aircraftId", "A dual flight needs an aircraft");
    if (!hasCfi) bad("cfiId", "A dual flight needs an instructor");
  } else if (v.flightType === "solo") {
    if (!hasAc) bad("aircraftId", "A solo flight needs an aircraft");
    if (v.soloSupervision && !hasCfi) bad("cfiId", "Supervised solo needs an instructor");
    if (!v.soloSupervision && hasCfi) bad("cfiId", "Unsupervised solo cannot have an instructor");
  } else {
    if (hasAc) bad("aircraftId", "Ground and simulator sessions do not use an aircraft");
    if (!hasCfi) bad("cfiId", "Ground and simulator sessions need an instructor");
    if (v.soloSupervision) bad("soloSupervision", "Only solo flights can be supervised-solo");
  }
  if (hasAc && v.estimatedTachHours == null) bad("estimatedTachHours", "Estimated Tach time is required for flights");
  const s = Date.parse(v.startTime);
  const e = Date.parse(v.endTime);
  if (!(e > s)) bad("endTime", "End must be after start");
  else if (e - s > 12 * 3600_000) bad("endTime", "A reservation cannot be longer than 12 hours");
});

export const UpdateInput = z
  .object({
    reservationId: uuid,
    startTime: iso.optional(),
    endTime: iso.optional(),
    aircraftId: uuid.optional(),
    cfiId: uuid.nullable().optional(),
    departureAirportId: uuid.nullable().optional(),
    estimatedTachHours: hours.optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    const { reservationId: _id, ...rest } = v;
    if (Object.values(rest).every((x) => x === undefined)) ctx.addIssue({ code: "custom", message: "Nothing to change" });
    if (v.startTime && v.endTime && !(Date.parse(v.endTime) > Date.parse(v.startTime))) {
      ctx.addIssue({ code: "custom", path: ["endTime"], message: "End must be after start" });
    }
  });

export const CancelInput = z.object({ reservationId: uuid, reason: z.string().trim().max(500).optional() });
export const HoldInput = z.object({ reservationId: uuid });

const meter = z
  .number()
  .min(0)
  .max(99999.9)
  .refine(tenth, "Meter readings have one decimal place");

export const SquawkInput = z.object({
  description: z.string().trim().min(1).max(4000),
  severity: z.enum(["minor", "grounding"]).default("minor"),
});

export const CheckInInput = z.object({
  reservationId: uuid,
  /** Required for flights, omitted for ground/sim. */
  hobbsEnd: meter.nullish(),
  tachEnd: meter.nullish(),
  /** Staff only; students' value is ignored by the database. */
  cfiMinutes: z.number().int().min(0).max(1440).nullish(),
  squawks: z.array(SquawkInput).max(10).default([]),
});

export const WebhookUrlInput = z.object({ url: z.string().trim().max(2048).nullable() });
