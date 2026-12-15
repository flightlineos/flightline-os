import { NextResponse } from "next/server";
import { readSession } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";
import { flightLogCsv } from "@/lib/training/progress";
import { loadFlightEntries } from "@/lib/training/progress-load";
import { schoolTimezone } from "@/lib/training/load";

export const dynamic = "force-dynamic";

/** CSV flight log. Students get their own; staff pass ?student=<people id>. */
export async function GET(req: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  const svc = createServiceClient();
  let q = svc.from("people").select("id, full_name").eq("ghl_location_id", session.locationId).eq("role", "student");
  if (session.appRole === "student") q = q.eq("ghl_user_id", session.userId);
  else {
    const id = new URL(req.url).searchParams.get("student") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Choose a student" }, { status: 400 });
    q = q.eq("id", id);
  }
  const { data: p } = await q.maybeSingle();
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const tz = await schoolTimezone(session.locationId);
  const entries = (await loadFlightEntries(session.locationId, [String(p.id)], tz)).get(String(p.id)) ?? [];
  const name = String(p.full_name).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "student";
  return new NextResponse(flightLogCsv(entries), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="flight-log-${name}.csv"`,
      "cache-control": "no-store",
    },
  });
}
