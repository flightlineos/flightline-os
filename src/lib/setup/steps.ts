/** Pure: which setup steps a school has finished, from a few counts. Shared by the loader and tests. */
export type SetupCounts = {
  aircraft: number;
  aircraftWithoutRate: number; // for-hire aircraft with no hourly rate
  instructorsWithoutRate: number; // active CFIs with no flight rate
  students: number;
  instructors: number;
  paymentsEnabled: boolean;
  reservations: number;
};

export type SetupStepKey = "aircraft" | "rates" | "people" | "payments" | "first-flight";
export type SetupStep = { key: SetupStepKey; title: string; detail: string; done: boolean; href: string; cta: string };

export function buildSetupSteps(c: SetupCounts): SetupStep[] {
  const ratesMissing = c.aircraftWithoutRate + c.instructorsWithoutRate;
  return [
    {
      key: "aircraft", title: "Add your aircraft", href: "/maintenance", cta: "Add aircraft",
      done: c.aircraft > 0,
      detail: c.aircraft > 0 ? `${c.aircraft} on the board` : "Each airplane becomes a column on the schedule.",
    },
    {
      key: "rates", title: "Set your rates", href: "/billing#rates", cta: "Set rates",
      done: c.aircraft > 0 && ratesMissing === 0,
      detail: c.aircraft === 0 ? "Hourly rates for each airplane and instructor, so check-in bills automatically."
        : ratesMissing === 0 ? "Check-ins bill automatically"
        : `${ratesMissing} ${ratesMissing === 1 ? "airplane or instructor still needs" : "airplanes or instructors still need"} a rate`,
    },
    {
      key: "people", title: "Add your students and instructors", href: "/team", cta: "Add people",
      done: c.students > 0,
      detail: c.students > 0
        ? `${c.students} ${c.students === 1 ? "student" : "students"}, ${c.instructors} ${c.instructors === 1 ? "instructor" : "instructors"}`
        : "They get a welcome email with their sign-in, and can book from their phone.",
    },
    {
      key: "payments", title: "Turn on online payments", href: "/billing#online-payments", cta: "Connect Stripe",
      done: c.paymentsEnabled,
      detail: c.paymentsEnabled ? "Students can pay by card from their phone" : "Connect your own Stripe account. Money goes straight to you.",
    },
    {
      key: "first-flight", title: "Book your first flight", href: "/dispatch#schedule", cta: "Book a flight",
      done: c.reservations > 0,
      detail: c.reservations > 0 ? "You're flying" : "Tap an open slot on the schedule, or use New reservation.",
    },
  ];
}
