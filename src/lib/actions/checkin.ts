"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { STAFF, guard, invalid } from "@/lib/actions/common";
import { requireRole } from "@/lib/session";
import { recordFlightCheckin } from "@/lib/flightline/checkin";

const CheckinSchema = z
  .object({
    reservationId: z.string().min(1, "Reservation ID is required"),
    tailNumber: z.string().min(2, "Tail number is required"),
    hobbsStart: z.coerce.number().nonnegative(),
    hobbsEnd: z.coerce.number().nonnegative(),
    tachStart: z.coerce.number().nonnegative(),
    tachEnd: z.coerce.number().nonnegative(),
    next100HourDueTach: z.coerce.number().positive(),
    squawkNotes: z.string().max(1000).optional(),
  })
  .refine((v) => v.hobbsEnd >= v.hobbsStart, {
    message: "End Hobbs must be greater than or equal to start Hobbs.",
    path: ["hobbsEnd"],
  })
  .refine((v) => v.tachEnd >= v.tachStart, {
    message: "End Tach must be greater than or equal to start Tach.",
    path: ["tachEnd"],
  });

export async function submitFlightCheckinAction(input: unknown) {
  return guard(async () => {
    const session = await requireRole(...STAFF);
    const parsed = CheckinSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);

    const record = await recordFlightCheckin(session.locationId, parsed.data, session.memberId ?? session.userId);
    revalidatePath("/dispatch");
    revalidatePath("/team");
    return { ok: true, record };
  });
}
