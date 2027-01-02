import { NextResponse, type NextRequest } from "next/server";
import { appOrigin, isSameOrigin } from "@/lib/auth/origin";
import { findDemoMember, type DemoRole } from "@/lib/demo/sandbox";
import { isDemoTenant } from "@/lib/demo/tenant";
import { isDevAuthEnabled } from "@/lib/env";
import { buildSessionCookies, readSession, signSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HOME: Record<DemoRole, string> = { admin: "/dashboard", cfi: "/dispatch", student: "/" };

/** Demo banner "View as": signs in as the same demo school's admin, instructor or student. Demos only. */
export async function POST(req: NextRequest) {
  const to = (path: string) => NextResponse.redirect(new URL(path, appOrigin(req)), 303);
  if (!isSameOrigin(req)) return to("/demo?error=blocked");
  const session = await readSession();
  if (!session || !isDemoTenant(session.locationId)) return to("/demo");
  const form = await req.formData().catch(() => null);
  const role = String(form?.get("role") ?? "") as DemoRole;
  if (!(role in HOME)) return to("/dispatch");
  const m = await findDemoMember(session.locationId, role);
  if (!m) return to("/demo?error=expired");
  const token = await signSession({ userId: m.id, memberId: m.id, locationId: session.locationId, appRole: role, email: m.email, name: m.name });
  // The guided demo can send the visitor to a specific page after switching (same-site paths only).
  const next = String(form?.get("next") ?? "");
  const res = to(/^\/(?![/\\])[\w\-/?=&%.]*$/.test(next) ? next : HOME[role]);
  for (const c of buildSessionCookies(token, { devInsecure: isDevAuthEnabled() })) res.headers.append("Set-Cookie", c);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
