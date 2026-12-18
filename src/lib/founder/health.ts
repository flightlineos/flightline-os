// School health score (0–100) for the founder dashboard. Pure.
// Schools that use more of FlightLine stay; one that only schedules is likely to leave.
// Four equal parts (25 each), all over the last 30 days:
//   flying    – flights checked in (full marks at 10+)
//   notes     – lesson notes for those flights (share of check-ins with notes)
//   payments  – students paying online by card (full marks at 1 card payment per 4 check-ins)
//   students  – share of active students who flew

export type HealthInput = { checkins30: number; notes30: number; cardPayments30: number; studentsFlown30: number; students: number };
export type Health = { score: number; label: "Healthy" | "Watch" | "At risk"; parts: { flying: number; notes: number; payments: number; students: number } };

const part = (ratio: number) => Math.round(Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0)) * 25);

export function schoolHealth(h: HealthInput): Health {
  const parts = {
    flying: part(h.checkins30 / 10),
    notes: h.checkins30 ? part(h.notes30 / h.checkins30) : 0,
    payments: h.checkins30 ? part(h.cardPayments30 / (h.checkins30 / 4)) : 0,
    students: h.students ? part(h.studentsFlown30 / h.students) : 0,
  };
  const score = parts.flying + parts.notes + parts.payments + parts.students;
  return { score, label: score >= 70 ? "Healthy" : score >= 40 ? "Watch" : "At risk", parts };
}
