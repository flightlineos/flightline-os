import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { env } from "@/lib/env";
import { AuthError, authErrorResponse } from "@/lib/auth/errors";
import { decryptGhlPayload } from "@/lib/ghl/payload";
import { resolveIdentity } from "@/lib/auth/resolve-identity";
import { buildSessionCookie, readSession, signSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ payload: z.string().min(16).max(8192) });

// The session cookie is SameSite=None, so state-changing endpoints must reject cross-site callers.
function assertSameOrigin(req: NextRequest) {
  const expected = new URL(env().APP_URL).origin;
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if (origin !== expected || (site && site !== "same-origin")) {
    throw new AuthError("BAD_ORIGIN", 403);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);

    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) throw new AuthError("INVALID_PAYLOAD", 400);

    const ghl = decryptGhlPayload(body.data.payload);
    const { appRole, name } = await resolveIdentity(ghl);

    const existing = await readSession();
    const changed =
      !existing ||
      existing.locationId !== ghl.locationId ||
      existing.userId !== ghl.userId ||
      existing.appRole !== appRole;

    const token = await signSession({
      userId: ghl.userId,
      locationId: ghl.locationId,
      appRole,
      email: ghl.email,
      name: name ?? ghl.name,
    });

    const res = NextResponse.json({ ok: true, changed });
    res.headers.append("Set-Cookie", buildSessionCookie(token));
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    return authErrorResponse(e);
  }
}
