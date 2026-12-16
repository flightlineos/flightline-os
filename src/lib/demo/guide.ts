// The guided demo: five things to try. Shared by the guide panel (client) and the progress API (server).

export const GUIDE_STEPS = ["checkin", "notes", "ground", "student", "instructor"] as const;
export type GuideStep = (typeof GUIDE_STEPS)[number];

export const isGuideStep = (s: unknown): s is GuideStep => typeof s === "string" && (GUIDE_STEPS as readonly string[]).includes(s);

export const STEP_LABEL: Record<GuideStep, string> = {
  checkin: "checked in a flight",
  notes: "sent lesson notes",
  ground: "grounded an airplane",
  student: "viewed the student app",
  instructor: "viewed the instructor app",
};

/** Called where the real action succeeds (check-in, lesson notes, grounding squawk). Does nothing outside a browser. */
export function demoStep(step: GuideStep): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("flightline:demo-step", { detail: step }));
}
