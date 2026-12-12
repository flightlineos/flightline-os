"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sendReceiptEmail } from "@/lib/email/flights";
import { chargeAfterCheckin, type AutopayOutcome } from "@/lib/payments/autopay";
import { z } from "zod";
import { STAFF, fail, guard, invalid, type ActionResult } from "@/lib/actions/common";
import { requireRole } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";
import { money } from "./pricing";

// All money is integer cents. Every write is pinned to the caller's own school (session.locationId),
// and every referenced row is re-checked to belong to that school before writing.

const Cents = z.number().int().min(0).max(10_000_000);
const MANAGERS = ["admin", "dispatcher"] as const;

function refresh(studentId?: string) {
  revalidatePath("/billing");
  if (studentId) revalidatePath(`/billing/students/${studentId}`);
  revalidatePath("/dispatch");
  revalidatePath("/");
}

async function studentInSchool(locationId: string, studentId: string): Promise<boolean> {
  const { data } = await createServiceClient().from("people").select("id").eq("ghl_location_id", locationId).eq("id", studentId).eq("role", "student").maybeSingle();
  return !!data;
}

const dbFail = (msg: string | undefined) => {
  console.error("[billing]", msg);
  return fail("DB_ERROR", "Couldn't save that. Please try again.");
};

// ------------------------------------------------------------------------------------- rates
const AircraftRatesInput = z.object({
  aircraftId: z.string().uuid(),
  hourlyRateCents: Cents.nullable(),
  billingBasis: z.enum(["hobbs", "tach"]),
  fuelBilling: z.enum(["wet", "dry"]),
  fuelPriceCentsPerGal: z.number().int().min(0).max(100_000).nullable(),
});

export async function saveAircraftRates(input: unknown): Promise<ActionResult> {
  return guard(async () => {
    const p = AircraftRatesInput.safeParse(input);
    if (!p.success) return invalid(p.error);
    const s = await requireRole(...MANAGERS);
    const d = p.data;
    const { data, error } = await createServiceClient().from("aircraft")
      .update({ hourly_rate_cents: d.hourlyRateCents, billing_basis: d.billingBasis, fuel_billing: d.fuelBilling, fuel_price_cents_per_gal: d.fuelPriceCentsPerGal })
      .eq("id", d.aircraftId).eq("ghl_location_id", s.locationId).select("id").maybeSingle();
    if (error) return dbFail(error.message);
    if (!data) return fail("NOT_FOUND", "Aircraft not found.");
    refresh();
    return { ok: true };
  });
}

const InstructorRatesInput = z.object({ personId: z.string().uuid(), flightRateCents: Cents.nullable(), groundRateCents: Cents.nullable() });

export async function saveInstructorRates(input: unknown): Promise<ActionResult> {
  return guard(async () => {
    const p = InstructorRatesInput.safeParse(input);
    if (!p.success) return invalid(p.error);
    const s = await requireRole(...MANAGERS);
    const { data, error } = await createServiceClient().from("people")
      .update({ flight_rate_cents: p.data.flightRateCents, ground_rate_cents: p.data.groundRateCents })
      .eq("id", p.data.personId).eq("ghl_location_id", s.locationId).eq("role", "cfi").select("id").maybeSingle();
    if (error) return dbFail(error.message);
    if (!data) return fail("NOT_FOUND", "Instructor not found.");
    refresh();
    return { ok: true };
  });
}

// ----------------------------------------------------------------------- account entries
const PaymentInput = z.object({
  studentId: z.string().uuid(),
  amountCents: Cents.min(1, "Enter an amount"),
  method: z.enum(["cash", "check", "card", "other"]),
  note: z.string().trim().max(300).optional(),
});

export async function recordPayment(input: unknown): Promise<ActionResult> {
  return guard(async () => {
    const p = PaymentInput.safeParse(input);
    if (!p.success) return invalid(p.error);
    const s = await requireRole(...MANAGERS);
    if (!(await studentInSchool(s.locationId, p.data.studentId))) return fail("NOT_FOUND", "Student not found.");
    const label = { cash: "Cash", check: "Check", card: "Card", other: "Other" }[p.data.method];
    const { error } = await createServiceClient().from("ledger_entries").insert({
      ghl_location_id: s.locationId, student_id: p.data.studentId, kind: "payment", method: p.data.method,
      description: `Payment · ${label}${p.data.note ? ` · ${p.data.note}` : ""}`.slice(0, 300),
      amount_cents: -p.data.amountCents, created_by: s.userId,
    });
    if (error) return dbFail(error.message);
    refresh(p.data.studentId);
    return { ok: true };
  });
}

const ChargeInput = z.object({ studentId: z.string().uuid(), description: z.string().trim().min(2, "Describe the charge").max(200), amountCents: Cents.min(1, "Enter an amount") });

export async function addCharge(input: unknown): Promise<ActionResult> {
  return guard(async () => {
    const p = ChargeInput.safeParse(input);
    if (!p.success) return invalid(p.error);
    const s = await requireRole(...MANAGERS);
    if (!(await studentInSchool(s.locationId, p.data.studentId))) return fail("NOT_FOUND", "Student not found.");
    const { error } = await createServiceClient().from("ledger_entries").insert({
      ghl_location_id: s.locationId, student_id: p.data.studentId, kind: "charge", description: p.data.description,
      amount_cents: p.data.amountCents, created_by: s.userId,
    });
    if (error) return dbFail(error.message);
    refresh(p.data.studentId);
    return { ok: true };
  });
}

const CreditInput = z.object({ studentId: z.string().uuid(), amountCents: Cents.min(1, "Enter an amount"), reason: z.string().trim().min(3, "Say why").max(300) });

export async function addCredit(input: unknown): Promise<ActionResult> {
  return guard(async () => {
    const p = CreditInput.safeParse(input);
    if (!p.success) return invalid(p.error);
    const s = await requireRole(...MANAGERS);
    if (!(await studentInSchool(s.locationId, p.data.studentId))) return fail("NOT_FOUND", "Student not found.");
    const { error } = await createServiceClient().from("ledger_entries").insert({
      ghl_location_id: s.locationId, student_id: p.data.studentId, kind: "adjustment", description: `Credit · ${p.data.reason}`.slice(0, 300),
      reason: p.data.reason, amount_cents: -p.data.amountCents, created_by: s.userId,
    });
    if (error) return dbFail(error.message);
    refresh(p.data.studentId);
    return { ok: true };
  });
}

const VoidInput = z.object({ entryId: z.string().uuid(), reason: z.string().trim().min(3, "Say why").max(300) });

/** Never edits or deletes: adds an equal and opposite entry, so the history always adds up. */
export async function voidEntry(input: unknown): Promise<ActionResult> {
  return guard(async () => {
    const p = VoidInput.safeParse(input);
    if (!p.success) return invalid(p.error);
    const s = await requireRole(...MANAGERS);
    const svc = createServiceClient();
    const { data: e } = await svc.from("ledger_entries").select("*").eq("id", p.data.entryId).eq("ghl_location_id", s.locationId).maybeSingle();
    if (!e) return fail("NOT_FOUND", "Entry not found.");
    if (e.voids_entry_id) return fail("INVALID_INPUT", "A reversal can't itself be voided.");
    const { error } = await svc.from("ledger_entries").insert({
      ghl_location_id: s.locationId, student_id: e.student_id, reservation_id: e.reservation_id, kind: "adjustment",
      description: `Void · ${e.description}`.slice(0, 300), reason: p.data.reason,
      amount_cents: -Number(e.amount_cents), voids_entry_id: e.id, created_by: s.userId,
    });
    if (error) {
      if (error.code === "23505") return fail("ALREADY_EXISTS", "That entry was already voided.");
      return dbFail(error.message);
    }
    refresh(String(e.student_id));
    return { ok: true };
  });
}

// --------------------------------------------------------------- after a staff check-in
const FinalizeInput = z.object({
  checkinId: z.string().uuid(),
  fuelGallons: z.number().min(0).max(500).nullable().optional(),
  discountCents: Cents.nullable().optional(),
  discountReason: z.string().trim().max(300).optional(),
});

export type CheckinBill = { lines: { description: string; amountCents: number }[]; totalCents: number; balanceCents: number | null; reservationId: string; autopay: AutopayOutcome };

/**
 * The database already wrote the aircraft and instructor charges inside the check-in itself.
 * This adds the optional extras typed on the form (dry-rate fuel, a discount) and returns the bill.
 * Each extra is unique per check-in, so a retry can't double it.
 */
export async function finalizeCheckinBilling(input: unknown): Promise<ActionResult<CheckinBill>> {
  return guard<CheckinBill>(async () => {
    const p = FinalizeInput.safeParse(input);
    if (!p.success) return invalid(p.error);
    const s = await requireRole(...STAFF);
    const d = p.data;
    if ((d.discountCents ?? 0) > 0) {
      if (s.appRole !== "admin" && s.appRole !== "dispatcher") return fail("FORBIDDEN", "Only admins and dispatchers can give discounts.");
      if (!d.discountReason || d.discountReason.length < 3) return fail("INVALID_INPUT", "Say why the discount was given.");
    }
    const svc = createServiceClient();
    const { data: ci } = await svc.from("checkins").select("id, reservation_id").eq("id", d.checkinId).eq("ghl_location_id", s.locationId).maybeSingle();
    if (!ci) return fail("NOT_FOUND", "Check-in not found.");
    const { data: r } = await svc.from("reservations").select("id, student_id, aircraft_id").eq("id", String(ci.reservation_id)).eq("ghl_location_id", s.locationId).maybeSingle();
    if (!r) return fail("NOT_FOUND", "Reservation not found.");

    const base = { ghl_location_id: s.locationId, student_id: r.student_id, reservation_id: r.id, checkin_id: ci.id, created_by: s.userId };
    if ((d.fuelGallons ?? 0) > 0 && r.aircraft_id) {
      const { data: a } = await svc.from("aircraft").select("fuel_billing, fuel_price_cents_per_gal").eq("id", String(r.aircraft_id)).eq("ghl_location_id", s.locationId).maybeSingle();
      const price = Number(a?.fuel_price_cents_per_gal ?? 0);
      if (a?.fuel_billing === "dry" && price > 0) {
        const gal = Math.round(d.fuelGallons! * 10) / 10;
        const { error } = await svc.from("ledger_entries").insert({
          ...base, kind: "charge", line_key: "fuel", description: `Fuel · ${gal.toFixed(1)} gal × ${money(price)}`,
          quantity: gal, unit_cents: price, amount_cents: Math.round(gal * price),
        });
        if (error && error.code !== "23505") return dbFail(error.message);
      }
    }
    if ((d.discountCents ?? 0) > 0) {
      const { error } = await svc.from("ledger_entries").insert({
        ...base, kind: "adjustment", line_key: "discount", description: `Discount · ${d.discountReason}`.slice(0, 300),
        reason: d.discountReason, amount_cents: -d.discountCents!,
      });
      if (error && error.code !== "23505") return dbFail(error.message);
    }

    // Extras are in, so the bill is final: charge the student's saved card if auto-pay is on.
    const autopay = await chargeAfterCheckin(s.locationId, String(r.id));
    const [{ data: lines }, { data: all }] = await Promise.all([
      svc.from("ledger_entries").select("description, amount_cents").eq("checkin_id", String(ci.id)).eq("ghl_location_id", s.locationId).order("created_at"),
      svc.from("ledger_entries").select("amount_cents").eq("student_id", String(r.student_id)).eq("ghl_location_id", s.locationId),
    ]);
    const out = (lines ?? []).map((l) => ({ description: String(l.description), amountCents: Number(l.amount_cents) }));
    refresh(String(r.student_id));
    try { after(() => sendReceiptEmail(s.locationId, String(r.id), autopay)); } catch (e) { console.error("[email] could not schedule receipt", e); }
    return {
      ok: true, lines: out, reservationId: String(r.id), autopay,
      totalCents: out.reduce((t, l) => t + l.amountCents, 0),
      balanceCents: all ? all.reduce((t, l) => t + Number(l.amount_cents), 0) : null,
    };
  });
}
