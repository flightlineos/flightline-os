import { NextResponse, after, type NextRequest } from "next/server";
import { isSameOrigin } from "@/lib/auth/origin";
import { isDemoTenant } from "@/lib/demo/tenant";
import { GUIDE_STEPS, isGuideStep } from "@/lib/demo/guide";
import { sendDemoHotLeadAlert } from "@/lib/email/account";
import { readSession } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Guided demo: record a step the visitor finished. The first check-in emails the team a "hot lead" note. */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false }, { status: 403 });
  const session = await readSession().catch(() => null);
  if (!session || !isDemoTenant(session.locationId)) return NextResponse.json({ ok: false }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { step?: unknown } | null;
  if (!isGuideStep(body?.step)) return NextResponse.json({ ok: false }, { status: 400 });
  const step = body.step;

  const svc = createServiceClient();
  const { data: lead } = await svc.from("demo_leads").select("id, first_name, email, steps, hot_alert_sent_at")
    .eq("demo_tenant", session.locationId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!lead) return NextResponse.json({ ok: true });
  const had = new Set(((lead.steps as string[] | null) ?? []).filter(isGuideStep));
  if (had.has(step)) return NextResponse.json({ ok: true, steps: [...had] });
  had.add(step);
  const steps = GUIDE_STEPS.filter((s) => had.has(s));
  const hot = step === "checkin" && !lead.hot_alert_sent_at;
  await svc.from("demo_leads").update({ steps, last_step_at: new Date().toISOString(), ...(hot ? { hot_alert_sent_at: new Date().toISOString() } : {}) }).eq("id", lead.id);
  if (hot) {
    try { after(() => sendDemoHotLeadAlert(String(lead.first_name), String(lead.email), steps).catch((e) => console.error("[demo] hot lead alert failed", e))); } catch {}
  }
  return NextResponse.json({ ok: true, steps });
}
