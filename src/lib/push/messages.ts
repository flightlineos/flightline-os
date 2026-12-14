/**
 * The text of every app notification. Pure, so it's unit-tested; the server sends these through web
 * push and the service worker (public/sw.js) shows them. Keep them short: a lock screen shows ~2 lines.
 */
export type PushMessage = {
  title: string;
  body: string;
  /** Where tapping the notification opens (same-origin path). */
  url: string;
  /** Same tag replaces an older notification about the same thing instead of stacking. */
  tag: string;
};

export type FlightFacts = {
  id: string; flightType: string; startMs: number; timezone: string; tail: string | null;
  studentName: string | null; cfiName: string | null;
};
export type Viewer = "student" | "cfi";

const KIND: Record<string, string> = { dual: "Dual", solo: "Solo", ground: "Ground lesson", sim: "Sim" };

export function when(startMs: number, tz: string, withDay = true): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, ...(withDay ? { weekday: "short", month: "short", day: "numeric" } : {}), hour: "numeric", minute: "2-digit" }).format(startMs);
}

function what(f: FlightFacts, viewer: Viewer): string {
  const kind = KIND[f.flightType] ?? "Flight";
  const plane = f.tail ? ` in ${f.tail}` : "";
  const who = viewer === "cfi" ? (f.studentName ? ` with ${f.studentName}` : "") : f.cfiName ? ` with ${f.cfiName}` : "";
  return `${kind}${plane}${who}`;
}

const home = (viewer: Viewer) => (viewer === "student" ? "/" : "/dispatch");

export function bookingPush(event: "BOOKED" | "UPDATED" | "CANCELED", f: FlightFacts, viewer: Viewer): PushMessage {
  const title = event === "BOOKED" ? "Flight booked" : event === "UPDATED" ? "Flight changed" : "Flight cancelled";
  return { title, body: `${what(f, viewer)}, ${when(f.startMs, f.timezone)}`, url: home(viewer), tag: `flight-${f.id}` };
}

export function reminderPush(f: FlightFacts, viewer: Viewer): PushMessage {
  return { title: "Flying tomorrow", body: `${what(f, viewer)} at ${when(f.startMs, f.timezone, false)}. Check the weather and squawks.`, url: home(viewer), tag: `flight-${f.id}` };
}

export function weatherHoldPush(f: FlightFacts, viewer: Viewer): PushMessage {
  return { title: "Weather hold", body: `${what(f, viewer)}, ${when(f.startMs, f.timezone)} is on weather hold. Check with your school before heading out.`, url: home(viewer), tag: `flight-${f.id}` };
}

export function receiptPush(p: { reservationId: string; total: string; tail: string | null; autopay?: { status: string; card?: string } }): PushMessage {
  const plane = p.tail ? ` in ${p.tail}` : "";
  if (p.autopay?.status === "declined") {
    return { title: "Card declined", body: `Your ${p.autopay.card ?? "card"} was declined for ${p.total}${plane}. Update it in FlightLine.`, url: "/", tag: `receipt-${p.reservationId}` };
  }
  const paid = p.autopay?.status === "paid" ? ` Paid with your ${p.autopay.card ?? "card"}.` : "";
  return { title: "Receipt", body: `${p.total} for your flight${plane}.${paid}`, url: `/receipt/${p.reservationId}`, tag: `receipt-${p.reservationId}` };
}

export function groundedPush(p: { tail: string; reason: string }): PushMessage {
  const reason = p.reason.length > 90 ? `${p.reason.slice(0, 87)}…` : p.reason;
  return { title: `${p.tail} grounded`, body: reason, url: "/squawks", tag: `grounded-${p.tail}` };
}

/** To the front desk (admins/dispatchers) when a student books or cancels on their own. */
export function studentSelfServePush(event: "BOOKED" | "CANCELED", f: FlightFacts): PushMessage {
  const kind = KIND[f.flightType] ?? "Flight";
  const detail = `${kind}${f.tail ? ` in ${f.tail}` : ""}${f.cfiName ? ` with ${f.cfiName}` : ""}, ${when(f.startMs, f.timezone)}`;
  return {
    title: event === "BOOKED" ? "Student booked a flight" : "Student cancelled a flight",
    body: `${f.studentName ?? "A student"}: ${detail}`,
    url: "/dispatch",
    tag: `staff-flight-${f.id}`,
  };
}
