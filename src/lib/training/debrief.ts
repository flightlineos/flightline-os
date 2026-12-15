// Pure debrief helpers (no server-only), shared by the forms, the server and the tests.
import type { PushMessage } from "@/lib/push/messages";

/** One-tap items for the "Covered" list. Instructors can add their own. */
export const COMMON_ITEMS = [
  "Preflight", "Radio calls", "Taxi", "Normal takeoff & landing", "Pattern work", "Crosswind landings",
  "Short field", "Soft field", "Go-arounds", "Slow flight", "Power-off stalls", "Power-on stalls",
  "Steep turns", "Ground reference", "Emergency procedures", "Engine failure", "Forward slips",
  "Navigation / XC", "Diversion", "Night", "Hood work", "Approaches", "Holds", "Checkride prep",
] as const;

export type Debrief = {
  id: string;
  reservationId: string;
  studentId: string;
  cfiName: string | null;
  lessonDate: string; // YYYY-MM-DD, school-local
  flightType: string | null;
  tail: string | null;
  covered: string[];
  wentWell: string | null;
  workOn: string | null;
  nextUp: string | null;
};

const MAX_ITEMS = 30;
const MAX_ITEM_LEN = 60;

/** Trimmed, de-duplicated (case-insensitive), capped list of covered items. */
export function cleanCovered(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    if (typeof raw !== "string") continue;
    const v = raw.replace(/\s+/g, " ").trim().slice(0, MAX_ITEM_LEN);
    const k = v.toLowerCase();
    if (!v || seen.has(k)) continue;
    seen.add(k);
    out.push(v);
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** True when there's something worth sending. */
export function hasContent(d: Pick<Debrief, "covered" | "wentWell" | "workOn" | "nextUp">): boolean {
  return d.covered.length > 0 || !!d.wentWell?.trim() || !!d.workOn?.trim() || !!d.nextUp?.trim();
}

export function debriefPush(d: Pick<Debrief, "reservationId" | "cfiName" | "covered" | "workOn" | "nextUp">): PushMessage {
  const first = d.cfiName?.split(/\s+/)[0];
  const parts: string[] = [];
  if (d.covered.length) parts.push(`Covered: ${d.covered.slice(0, 3).join(", ")}${d.covered.length > 3 ? "…" : ""}`);
  if (d.workOn) parts.push(`Work on: ${d.workOn}`);
  else if (d.nextUp) parts.push(`Next: ${d.nextUp}`);
  return {
    title: first ? `Lesson notes from ${first}` : "Your lesson notes",
    body: clip(parts.join(" · ") || "Tap to see your lesson notes.", 140),
    url: "/#last-lesson",
    tag: `debrief-${d.reservationId}`,
  };
}
