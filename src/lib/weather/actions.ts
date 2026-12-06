"use server";

import { z } from "zod";
import { AuthError } from "@/lib/auth/errors";
import { requireRole } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { evaluateReservations, type ReservationWeatherResult } from "./service";

type ActionResult = { ok: true; results: ReservationWeatherResult[] } | { ok: false; code: string };

const Refresh = z.object({
  fromIso: z.string().datetime().optional(),
  hours: z.number().int().min(1).max(72).default(48),
});
const One = z.object({ reservationId: z.string().uuid() });

async function run(fn: () => Promise<ReservationWeatherResult[]>): Promise<ActionResult> {
  try {
    return { ok: true, results: await fn() };
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, code: e.code };
    console.error("[weather] action failed", e);
    return { ok: false, code: "WEATHER_FAILED" };
  }
}

/** Re-evaluate every booked flight in the window (dispatch grid load / refresh button). Staff only. */
export async function refreshWeatherFlags(input?: unknown): Promise<ActionResult> {
  const parsed = Refresh.safeParse(input ?? {});
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  return run(async () => {
    await requireRole("admin", "dispatcher", "cfi");
    const { supabase, locationId } = await createTenantSupabaseClient();
    return evaluateReservations(supabase, locationId, parsed.data);
  });
}

/** Re-evaluate one reservation (e.g. right after it's booked or edited). Staff only. */
export async function evaluateReservationWeather(input: unknown): Promise<ActionResult> {
  const parsed = One.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
  return run(async () => {
    await requireRole("admin", "dispatcher", "cfi");
    const { supabase, locationId } = await createTenantSupabaseClient();
    return evaluateReservations(supabase, locationId, { reservationIds: [parsed.data.reservationId] });
  });
}
