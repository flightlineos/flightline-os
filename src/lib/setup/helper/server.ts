import "server-only";
import crypto from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import type { SetupStep } from "../steps";
import type { HelperSnapshot } from "./knowledge";

/** Off until the key is set, so the site looks the same without it. */
export const helperEnabled = () => !!process.env.ANTHROPIC_API_KEY;

export async function loadHelperSnapshot(tenantKey: string, steps: SetupStep[]): Promise<HelperSnapshot> {
  const svc = createServiceClient();
  const [aircraft, cfis] = await Promise.all([
    svc.from("aircraft").select("tail_number, is_for_hire, hourly_rate_cents, annual_due_date").eq("ghl_location_id", tenantKey).is("retired_at", null).order("tail_number").limit(200),
    svc.from("people").select("id", { count: "exact", head: true }).eq("ghl_location_id", tenantKey).eq("role", "cfi").eq("active", true).is("flight_rate_cents", null),
  ]);
  if (aircraft.error) throw new Error(aircraft.error.message);
  if (cfis.error) throw new Error(cfis.error.message);
  return {
    aircraft: (aircraft.data ?? []).map((a) => ({ tail: String(a.tail_number), forHire: !!a.is_for_hire, hasRate: a.hourly_rate_cents !== null, hasAnnual: !!a.annual_due_date })),
    instructorsWithoutRate: cfis.count ?? 0,
    steps,
  };
}

export const SCHOOL_DAILY = 30;
export const TOTAL_DAILY = 200;

/** Adds one to a shared 24-hour counter (the auth_throttle table) and returns the new count. */
async function bump(key: string): Promise<number> {
  const hashed = crypto.createHash("sha256").update(`fl-setup-helper:${key}`).digest("hex");
  const { data, error } = await createServiceClient().rpc("fl_auth_fail", { p_key: hashed, p_window_seconds: 86_400 });
  if (error) throw new Error(error.message);
  return Number(data);
}

/** Every question costs money, so if the count can't be read the question is refused. */
export async function takeQuestion(tenantKey: string): Promise<"ok" | "school" | "total"> {
  if ((await bump(`school:${tenantKey}`)) > SCHOOL_DAILY) return "school";
  if ((await bump("total")) > TOTAL_DAILY) return "total";
  return "ok";
}
