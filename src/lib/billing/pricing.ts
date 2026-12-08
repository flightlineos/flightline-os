// Pure pricing rules shared by the check-in review step and tests. They MUST match the database
// trigger public.fl_bill_checkin (supabase/migrations/20261208120000_billing_ledger.sql), which is
// what actually writes the charges.

export type BillingBasis = "hobbs" | "tach";
export type FuelBilling = "wet" | "dry";

export type AircraftRates = {
  tail: string;
  hourlyRateCents: number | null;
  billingBasis: BillingBasis;
  fuelBilling: FuelBilling;
  fuelPriceCentsPerGal: number | null;
};
export type InstructorRates = { name: string; flightRateCents: number | null; groundRateCents: number | null };

export type ChargeLine = { key: "aircraft" | "instructor" | "fuel" | "discount"; description: string; amountCents: number };

export type EstimateInput = {
  flightType: "dual" | "solo" | "ground" | "sim";
  aircraft: AircraftRates | null;
  hobbsDelta: number | null;
  tachDelta: number | null;
  instructor: InstructorRates | null;
  /** Minutes typed at check-in; null = use the same default as the database. */
  cfiMinutes: number | null;
  scheduledMinutes: number;
  fuelGallons?: number | null;
  discountCents?: number | null;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Instructor minutes the database will record when none are typed (mirrors check_in_reservation). */
export function defaultCfiMinutes(i: Pick<EstimateInput, "flightType" | "aircraft" | "hobbsDelta" | "scheduledMinutes" | "instructor">): number {
  if (!i.instructor) return 0;
  if (i.aircraft && i.flightType === "dual") return Math.round((i.hobbsDelta ?? 0) * 60);
  return Math.round(i.scheduledMinutes);
}

export function estimateCharges(i: EstimateInput): { lines: ChargeLine[]; totalCents: number } {
  const lines: ChargeLine[] = [];
  const ac = i.aircraft;
  if (ac && (ac.hourlyRateCents ?? 0) > 0) {
    const hours = ac.billingBasis === "tach" ? i.tachDelta : i.hobbsDelta;
    if (hours !== null && hours > 0) {
      const h = round1(hours);
      lines.push({
        key: "aircraft",
        description: `${ac.tail} · ${h.toFixed(1)} ${ac.billingBasis === "tach" ? "Tach" : "Hobbs"} hr × ${money(ac.hourlyRateCents!)}`,
        amountCents: Math.round(h * ac.hourlyRateCents!),
      });
    }
  }
  if (i.instructor && i.flightType !== "solo") {
    const minutes = i.cfiMinutes ?? defaultCfiMinutes(i);
    const rate = i.flightType === "ground" ? i.instructor.groundRateCents ?? i.instructor.flightRateCents : i.instructor.flightRateCents;
    if (minutes > 0 && (rate ?? 0) > 0) {
      lines.push({
        key: "instructor",
        description: `Instructor ${i.instructor.name} · ${minutes} min × ${money(rate!)}/hr`,
        amountCents: Math.round((minutes * rate!) / 60),
      });
    }
  }
  if (ac && ac.fuelBilling === "dry" && (ac.fuelPriceCentsPerGal ?? 0) > 0 && (i.fuelGallons ?? 0) > 0) {
    const gal = round1(i.fuelGallons!);
    lines.push({ key: "fuel", description: `Fuel · ${gal.toFixed(1)} gal × ${money(ac.fuelPriceCentsPerGal!)}`, amountCents: Math.round(gal * ac.fuelPriceCentsPerGal!) });
  }
  if ((i.discountCents ?? 0) > 0) {
    lines.push({ key: "discount", description: "Discount", amountCents: -Math.round(i.discountCents!) });
  }
  return { lines, totalCents: lines.reduce((s, l) => s + l.amountCents, 0) };
}

/** $1,234.50 / -$12.00 */
export function money(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "165" / "165.5" / "$1,200" -> cents; null when blank; NaN-safe. */
export function parseDollars(v: string): number | null | "invalid" {
  const s = v.replace(/[$,\s]/g, "");
  if (s === "") return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return "invalid";
  return Math.round(Number(s) * 100);
}
