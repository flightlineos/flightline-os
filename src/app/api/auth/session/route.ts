import { NextResponse } from "next/server";
import { readSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Lets the handshake screen confirm the browser actually stored the (partitioned) cookie.
export async function GET() {
  const s = await readSession();
  return NextResponse.json(
    s ? { authenticated: true, locationId: s.locationId, role: s.appRole } : { authenticated: false },
    { headers: { "Cache-Control": "no-store" } },
  );
}
