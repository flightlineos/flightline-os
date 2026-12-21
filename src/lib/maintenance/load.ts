import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInTz } from "@/lib/dispatch/time";
import type { AppRole } from "@/lib/session";

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

function daysBetweenDates(fromDateStr: string, dueDateRaw: unknown): number | null {
  if (typeof dueDateRaw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dueDateRaw)) return null;
  const [fy, fm, fd] = fromDateStr.split("-").map(Number);
  const [dy, dm, dd] = dueDateRaw.split("-").map(Number);
  return Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

export type MaintenanceAircraft = {
  id: string; tail: string; makeModel: string | null;
  status: "available" | "grounded" | "maintenance"; groundedReason: string | null;
  isForHire: boolean; currentHobbs: number; currentTach: number;
  next100hrTach: number | null; hoursTo100: number | null;
  annualDueDate: string | null; daysToAnnual: number | null;
  eltDueDate: string | null; daysToElt: number | null;
  transponderDueDate: string | null; daysToTransponder: number | null;
  openSquawksCount: number;
};

export type MaintenanceData = { timezone: string; today: string; canEdit: boolean; aircraft: MaintenanceAircraft[]; };

export async function loadMaintenanceData(supabase: SupabaseClient, locationId: string, role: AppRole): Promise<MaintenanceData> {
  const [loc, ac, sq] = await Promise.all([
    supabase.from("locations").select("timezone").eq("ghl_location_id", locationId).maybeSingle(),
    supabase.from("aircraft").select("*").eq("ghl_location_id", locationId).is("retired_at", null).order("tail_number"),
    supabase.from("squawks").select("aircraft_id").eq("ghl_location_id", locationId).eq("status", "open"),
  ]);
  for (const [name, r] of [["location", loc], ["aircraft", ac], ["squawks", sq]] as const) {
    if (r.error) throw new Error(`${name} read failed: ${r.error.message}`);
  }
  const timezone = (loc.data as Row | null)?.timezone ? String((loc.data as Row).timezone) : "America/Chicago";
  const today = todayInTz(timezone);
  const openSquawksByAc = new Map<string, number>();
  for (const row of (sq.data ?? []) as Row[]) {
    const id = String(row.aircraft_id ?? "");
    if (id) openSquawksByAc.set(id, (openSquawksByAc.get(id) ?? 0) + 1);
  }
  const aircraft: MaintenanceAircraft[] = ((ac.data ?? []) as Row[]).map((a) => {
    const currentTach = Number(a.current_tach ?? 0);
    const next100 = num(a.next_100hr_tach);
    const annualDueDate = typeof a.annual_due_date === "string" ? a.annual_due_date : null;
    const eltDueDate = typeof a.elt_due_date === "string" ? a.elt_due_date : null;
    const transponderDueDate = typeof a.transponder_due_date === "string" ? a.transponder_due_date : null;
    return {
      id: String(a.id), tail: String(a.tail_number), makeModel: (a.make_model as string | null) ?? null,
      status: a.status as MaintenanceAircraft["status"], groundedReason: (a.grounded_reason as string | null) ?? null,
      isForHire: !!a.is_for_hire, currentHobbs: Number(a.current_hobbs ?? 0), currentTach,
      next100hrTach: next100, hoursTo100: next100 === null ? null : Math.round((next100 - currentTach) * 10) / 10,
      annualDueDate, daysToAnnual: daysBetweenDates(today, annualDueDate),
      eltDueDate, daysToElt: daysBetweenDates(today, eltDueDate),
      transponderDueDate, daysToTransponder: daysBetweenDates(today, transponderDueDate),
      openSquawksCount: openSquawksByAc.get(String(a.id)) ?? 0,
    };
  });
  return { timezone, today, canEdit: role === "admin" || role === "dispatcher", aircraft };
}
