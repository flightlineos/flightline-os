import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { todayInTz } from "@/lib/dispatch/time";
import { HQ_TZ } from "@/lib/founder/load";
import { TRACKED_PATHS, decodeSource } from "@/lib/founder/source";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|monitor|curl|wget|python|node-fetch/i;

/** Public-page visit counter (landing, demo, trial). Counts only: day, page, source. Always 204. */
export async function POST(req: NextRequest) {
  const done = new NextResponse(null, { status: 204 });
  if (BOT.test(req.headers.get("user-agent") ?? "")) return done;
  const body = (await req.json().catch(() => null)) as { path?: unknown; source?: unknown } | null;
  const path = typeof body?.path === "string" && (TRACKED_PATHS as readonly string[]).includes(body.path) ? body.path : null;
  const source = typeof body?.source === "string" ? decodeSource(encodeURIComponent(body.source))?.source ?? null : null;
  if (!path || !source) return done;
  const { error } = await createServiceClient().rpc("count_site_visit", { p_day: todayInTz(HQ_TZ), p_path: path, p_source: source });
  if (error) console.error("[track] not counted", error.message);
  return done;
}
