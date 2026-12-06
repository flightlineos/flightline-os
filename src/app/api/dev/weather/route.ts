import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isDevAuthEnabled } from "@/lib/env";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { getStationWeather } from "@/lib/weather/cache";
import { evaluateWindow } from "@/lib/weather/evaluate";
import { resolveMinimums } from "@/lib/weather/minimums";
import { AuthError, authErrorResponse } from "@/lib/auth/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Q = z.object({
  icao: z.string().toUpperCase().regex(/^[A-Z0-9]{3,4}$/),
  runway: z.coerce.number().min(1).max(360).default(360),
  variation: z.coerce.number().min(-30).max(30).default(0), // degrees, east positive
  stage: z.enum(["pre_solo", "solo_student", "instrument", "commercial"]).default("pre_solo"),
  startMin: z.coerce.number().min(-60).max(4000).default(30), // minutes from now
  durMin: z.coerce.number().min(15).max(480).default(120),
});

/**
 * Dev-only: /api/dev/weather?icao=KMSN&runway=140&stage=pre_solo&startMin=30&durMin=120
 * Hits the real FAA API through the real cache, then evaluates a hypothetical flight.
 * 404s in production or when ENABLE_DEV_AUTH is off.
 */
export async function GET(req: NextRequest) {
  if (!isDevAuthEnabled()) return new NextResponse(null, { status: 404 });
  try {
    const q = Q.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!q.success) return NextResponse.json({ ok: false, issues: q.error.issues }, { status: 400 });
    const { supabase, locationId } = await createTenantSupabaseClient();

    const wx = (await getStationWeather(supabase, locationId, [q.data.icao])).get(q.data.icao) ?? null;
    const nowSec = Math.floor(Date.now() / 1000);
    const evaluation = evaluateWindow({
      startSec: nowSec + q.data.startMin * 60,
      endSec: nowSec + (q.data.startMin + q.data.durMin) * 60,
      nowSec,
      minimums: resolveMinimums({ stage: q.data.stage, max_wind_kts: null, max_crosswind_kts: null, min_ceiling_ft: null, min_visibility_sm: null }),
      runwayHeadingMag: q.data.runway,
      magneticVariationDeg: q.data.variation,
      metar: wx?.metar ?? null,
      taf: wx?.taf ?? null,
    });
    return NextResponse.json({ ok: true, station: q.data.icao, fetchedAt: wx?.fetchedAt ?? null, stale: wx?.stale ?? null, metar: wx?.metar ?? null, tafGroups: wx?.taf?.groups.length ?? 0, evaluation });
  } catch (e) {
    if (e instanceof AuthError) return authErrorResponse(e);
    console.error("[dev/weather]", e);
    return NextResponse.json({ ok: false, code: "INTERNAL" }, { status: 500 });
  }
}
