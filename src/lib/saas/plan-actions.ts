"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, type ActionResult } from "@/lib/actions/common";
import { requireRole } from "@/lib/session";
import { isDemoTenant, DEMO_OFF } from "@/lib/demo/tenant";
import { changeSchoolPlan } from "./plan";

const To = z.enum(["starter", "pro"]);

/** Admin: move the school between FlightLine ($99, up to 4 airplanes) and FlightLine Pro ($249). */
export async function switchPlan(to: unknown): Promise<ActionResult> {
  return guard(async () => {
    const t = To.safeParse(to);
    if (!t.success) return fail("INVALID_INPUT", "Unknown plan.");
    const s = await requireRole("admin");
    if (isDemoTenant(s.locationId)) return fail("DEMO", DEMO_OFF);
    const r = await changeSchoolPlan(s.locationId, t.data);
    if (!r.ok) return fail("PLAN", r.message);
    revalidatePath("/billing"); revalidatePath("/maintenance");
    return { ok: true };
  });
}
