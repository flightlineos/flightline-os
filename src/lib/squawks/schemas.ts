import { z } from "zod";

const uuid = z.string().uuid();

export const ReportSquawkInput = z.object({
  aircraftId: uuid,
  reservationId: uuid.nullish(),
  description: z.string().trim().min(1, "Describe the problem").max(4000),
  severity: z.enum(["minor", "grounding"]).default("minor"),
});

export const ResolveSquawkInput = z.object({ squawkId: uuid });

export const UploadMeta = z.object({ squawkId: uuid });
