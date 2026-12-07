import { NextResponse } from "next/server";
import { readSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Reports whether the browser holds a valid session cookie.
export async function GET() {
  const s = await readSession();
  return NextResponse.json(
    s ? { authenticated: true, locationId: s.locationId, role: s.appRole } : { authenticated: false },
    { headers: { "Cache-Control": "no-store" } },
  );
}
