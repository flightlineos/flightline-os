import "server-only";
import { env } from "@/lib/env";
import { loadReceipt } from "@/lib/billing/load";
import { money } from "@/lib/billing/pricing";
import { buildReservationIcs } from "@/lib/notifications/ics";
import { createServiceClient } from "@/lib/supabase/service";
import { fmtWhen, renderEmail } from "./layout";
import { sendEmail } from "./send";
import type { AutopayOutcome } from "@/lib/payments/autopay";
import { isDemoTenant } from "@/lib/demo/tenant";
import { bookingPush, receiptPush, reminderPush, studentSelfServePush, weatherHoldPush, type FlightFacts, type Viewer } from "@/lib/push/messages";
import { pushToManagers, pushToPerson } from "@/lib/push/send";
import { parentLinkFor } from "@/lib/parents/load";

type Row = Record<string, unknown>;
export type BookingEvent = "BOOKED" | "UPDATED" | "CANCELED";

const TYPE: Record<string, string> = { dual: "dual flight", solo: "solo flight", ground: "ground lesson", sim: "simulator session" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const appUrl = (path = "/") => `${env().APP_URL.replace(/\/+$/, "")}${path}`;


type FlightInfo = {
  id: string; flightType: string; startMs: number; endMs: number; tail: string | null; icao: string | null;
  schoolName: string; timezone: string; schoolEmail: string | null; locationId: string; studentId: string | null; cfiId: string | null;
  student: { name: string; email: string | null; guardian?: { name: string | null; email: string; url: string } | null } | null; cfi: { name: string; email: string | null } | null;
};

async function loadFlights(ids: string[]): Promise<FlightInfo[]> {
  if (ids.length === 0) return [];
  const svc = createServiceClient();
  const { data: rs } = await svc.from("reservations").select("*").in("id", ids);
  const rows = ((rs ?? []) as Row[]).filter((r) => !isDemoTenant(String(r.ghl_location_id))); // demos never email
  if (rows.length === 0) return [];
  const locs = [...new Set(rows.map((r) => String(r.ghl_location_id)))];
  const personIds = [...new Set(rows.flatMap((r) => [r.student_id, r.cfi_id]).filter(Boolean).map(String))];
  const aircraftIds = [...new Set(rows.map((r) => r.aircraft_id).filter(Boolean).map(String))];
  const airportIds = [...new Set(rows.map((r) => r.departure_airport_id).filter(Boolean).map(String))];
  const [l, o, p, a, ap] = await Promise.all([
    svc.from("locations").select("ghl_location_id, name, timezone").in("ghl_location_id", locs),
    svc.from("organizations").select("tenant_key, name, contact_email").in("tenant_key", locs),
    personIds.length ? svc.from("people").select("id, full_name, email, role, guardian_name, guardian_email, guardian_link_version").in("id", personIds) : Promise.resolve({ data: [] }),
    aircraftIds.length ? svc.from("aircraft").select("id, tail_number").in("id", aircraftIds) : Promise.resolve({ data: [] }),
    airportIds.length ? svc.from("airports").select("id, icao_airport_code").in("id", airportIds) : Promise.resolve({ data: [] }),
  ]);
  const locOf = new Map(((l.data ?? []) as Row[]).map((x) => [String(x.ghl_location_id), x]));
  const orgOf = new Map(((o.data ?? []) as Row[]).map((x) => [String(x.tenant_key), x]));
  const personOf = new Map(((p.data ?? []) as Row[]).map((x) => [String(x.id), {
    name: String(x.full_name), email: (x.email as string | null) ?? null,
    guardian: x.role === "student" && x.guardian_email ? { name: (x.guardian_name as string | null) ?? null, email: String(x.guardian_email), url: parentLinkFor(String(x.id), Number(x.guardian_link_version ?? 1)) } : null,
  }]));
  const tailOf = new Map(((a.data ?? []) as Row[]).map((x) => [String(x.id), String(x.tail_number)]));
  const icaoOf = new Map(((ap.data ?? []) as Row[]).map((x) => [String(x.id), String(x.icao_airport_code)]));
  return rows.map((r) => {
    const loc = locOf.get(String(r.ghl_location_id));
    const org = orgOf.get(String(r.ghl_location_id));
    return {
      id: String(r.id), flightType: String(r.flight_type),
      startMs: Date.parse(String(r.start_time)), endMs: Date.parse(String(r.end_time)),
      tail: r.aircraft_id ? tailOf.get(String(r.aircraft_id)) ?? null : null,
      icao: r.departure_airport_id ? icaoOf.get(String(r.departure_airport_id)) ?? null : null,
      schoolName: String(org?.name ?? loc?.name ?? "Your flight school"),
      timezone: String(loc?.timezone ?? "America/Chicago"),
      schoolEmail: (org?.contact_email as string | null) ?? null,
      locationId: String(r.ghl_location_id),
      studentId: r.student_id ? String(r.student_id) : null,
      cfiId: r.cfi_id ? String(r.cfi_id) : null,
      student: r.student_id ? personOf.get(String(r.student_id)) ?? null : null,
      cfi: r.cfi_id ? personOf.get(String(r.cfi_id)) ?? null : null,
    };
  });
}

type Recipient = "student" | "cfi" | "parent";

function flightRows(f: FlightInfo, viewer: Recipient): [string, string][] {
  const rows: [string, string][] = [["When", fmtWhen(f.startMs, f.endMs, f.timezone)], ["Type", cap(TYPE[f.flightType] ?? f.flightType)]];
  if (f.tail) rows.push(["Aircraft", f.tail]);
  if (f.icao) rows.push(["Departing", f.icao]);
  if (viewer === "parent" && f.student) rows.push(["Student", f.student.name]);
  if (viewer !== "cfi" && f.cfi) rows.push(["Instructor", f.cfi.name]);
  if (viewer === "cfi" && f.student) rows.push(["Student", f.student.name]);
  return rows;
}

/** Student and instructor; with parents, also the student's parent/guardian (a copy, linked to their parent page). */
function recipients(f: FlightInfo, withParents = false) {
  const out: { name: string; email: string; viewer: Recipient; url?: string }[] = [];
  if (f.student?.email) out.push({ name: f.student.name, email: f.student.email, viewer: "student" });
  if (f.cfi?.email && f.cfi.email.toLowerCase() !== f.student?.email?.toLowerCase()) out.push({ name: f.cfi.name, email: f.cfi.email, viewer: "cfi" });
  const g = f.student?.guardian;
  if (withParents && g && !out.some((r) => r.email.toLowerCase() === g.email.toLowerCase())) out.push({ name: g.name ?? "Parent", email: g.email, viewer: "parent", url: g.url });
  return out;
}

const facts = (f: FlightInfo): FlightFacts => ({ id: f.id, flightType: f.flightType, startMs: f.startMs, timezone: f.timezone, tail: f.tail, studentName: f.student?.name ?? null, cfiName: f.cfi?.name ?? null });

/** The same news as an app notification, to the student and instructor (whoever turned notifications on). */
async function pushBoth(f: FlightInfo, build: (f: FlightFacts, viewer: Viewer) => import("@/lib/push/messages").PushMessage): Promise<void> {
  const ff = facts(f);
  await Promise.all([
    pushToPerson(f.locationId, f.studentId, build(ff, "student")),
    f.cfiId && f.cfiId !== f.studentId ? pushToPerson(f.locationId, f.cfiId, build(ff, "cfi")) : Promise.resolve(0),
  ]);
}

/** A student booked or cancelled on their own: tell the front desk (minus the flight's own instructor/student, who got theirs). */
export async function notifyStaffOfStudentChange(reservationId: string, event: "BOOKED" | "CANCELED"): Promise<void> {
  try {
    const [f] = await loadFlights([reservationId]);
    if (f) await pushToManagers(f.locationId, studentSelfServePush(event, facts(f)), [f.cfiId, f.studentId].filter((x): x is string => !!x));
  } catch (e) {
    console.error("[push] front-desk notice failed", e);
  }
}

/** Weather hold: app notification only (it's urgent and short; the board shows it to staff). */
export async function notifyWeatherHold(reservationId: string): Promise<void> {
  try {
    const [f] = await loadFlights([reservationId]);
    if (f) await pushBoth(f, weatherHoldPush);
  } catch (e) {
    console.error("[push] weather hold failed", e);
  }
}

/** Booking confirmation / change / cancellation to the flight's student and instructor only, with a calendar invite. */
export async function sendBookingEmails(reservationId: string, event: BookingEvent): Promise<void> {
  try {
    const [f] = await loadFlights([reservationId]);
    if (!f) return;
    const label = TYPE[f.flightType] ?? "flight";
    const shortWhen = new Intl.DateTimeFormat("en-US", { timeZone: f.timezone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(f.startMs);
    const what = `${shortWhen}${f.tail ? ` · ${f.tail}` : ""}`;
    const subject = event === "BOOKED" ? `Booked: ${what}` : event === "UPDATED" ? `Changed: ${what}` : `Cancelled: ${what}`;
    const heading = event === "BOOKED" ? "You're on the schedule" : event === "UPDATED" ? "Your flight was changed" : "Your flight was cancelled";
    await Promise.all(recipients(f, true).map((r) => {
      const who = r.viewer === "parent" && f.student ? ` for ${f.student.name.split(" ")[0]}` : "";
      const intro = event === "BOOKED" ? `${f.schoolName} booked a ${label}${who}${r.viewer === "cfi" && f.student ? ` with ${f.student.name}` : ""}.`
        : event === "UPDATED" ? `${f.schoolName} updated this ${label}${who}. Here are the current details.`
        : `${f.schoolName} cancelled this ${label}${who}.`;
      const { html, text } = renderEmail({
        preheader: `${heading} · ${fmtWhen(f.startMs, f.endMs, f.timezone)}`,
        heading, intro, rows: flightRows(f, r.viewer),
        cta: r.viewer === "parent" && r.url ? { label: "See all lessons", url: r.url } : { label: "Open FlightLine", url: appUrl(r.viewer === "student" ? "/" : "/dispatch") },
        outro: event === "CANCELED" ? "The calendar event attached removes it from your calendar." : "Add it to your calendar with the attached invite.",
        footer: `${f.schoolName} · sent by FlightLine`,
      });
      const ics = buildReservationIcs({
        reservationId: f.id, sequence: Math.floor(Date.now() / 1000), method: event === "CANCELED" ? "CANCEL" : "REQUEST",
        title: `${label[0].toUpperCase()}${label.slice(1)}${f.tail ? ` · ${f.tail}` : ""}`,
        description: `${f.schoolName}${r.viewer !== "cfi" && f.cfi ? ` · Instructor ${f.cfi.name}` : r.viewer === "cfi" && f.student ? ` · Student ${f.student.name}` : ""}`,
        locationIcao: f.icao ?? f.schoolName, startIso: new Date(f.startMs).toISOString(), endIso: new Date(f.endMs).toISOString(),
        organizerEmail: "no-reply@flightlineos.com", attendeeEmail: r.email, attendeeName: r.name,
      });
      return sendEmail({ to: r.email, subject, html, text, replyTo: f.schoolEmail ?? undefined, attachments: [{ filename: "flight.ics", content: ics, contentType: "text/calendar" }] });
    }));
    await pushBoth(f, (ff, v) => bookingPush(event, ff, v));
  } catch (e) {
    console.error("[email] booking emails failed", e);
  }
}

/**
 * Evening-before reminders. Claims each flight first (reminder_sent_at) so overlapping runs never
 * double-send. Window 10-34 h ahead: a daily run reaches every flight once, the evening before.
 */
export async function sendDayAheadReminders(nowMs = Date.now()): Promise<{ flights: number; emails: number }> {
  const svc = createServiceClient();
  const { data: claimed, error } = await svc.from("reservations")
    .update({ reminder_sent_at: new Date(nowMs).toISOString() })
    .eq("status", "booked").is("reminder_sent_at", null)
    .gte("start_time", new Date(nowMs + 10 * 3600e3).toISOString())
    .lt("start_time", new Date(nowMs + 34 * 3600e3).toISOString())
    .select("id");
  if (error) { console.error("[email] reminder claim failed", error.message); return { flights: 0, emails: 0 }; }
  const flights = await loadFlights((claimed ?? []).map((r) => String(r.id)));
  let emails = 0;
  for (const f of flights) {
    for (const r of recipients(f)) {
      const { html, text } = renderEmail({
        preheader: `Tomorrow: ${fmtWhen(f.startMs, f.endMs, f.timezone)}`,
        heading: "Reminder: you're flying tomorrow",
        intro: `A reminder from ${f.schoolName}. Check the weather and your squawks before you head out.`,
        rows: flightRows(f, r.viewer),
        cta: { label: "Open FlightLine", url: appUrl(r.viewer === "student" ? "/" : "/dispatch") },
        outro: "Can't make it? Let your school know as early as you can.",
        footer: `${f.schoolName} · sent by FlightLine`,
      });
      const res = await sendEmail({ to: r.email, subject: `Tomorrow: ${TYPE[f.flightType] ?? "flight"}${f.tail ? ` in ${f.tail}` : ""} at ${new Intl.DateTimeFormat("en-US", { timeZone: f.timezone, hour: "numeric", minute: "2-digit" }).format(f.startMs)}`, html, text, replyTo: f.schoolEmail ?? undefined });
      if (res.ok) emails++;
    }
    await pushBoth(f, reminderPush);
  }
  return { flights: flights.length, emails };
}

/** Itemized receipt to the student after check-in (only when something was charged). */
export async function sendReceiptEmail(locationId: string, reservationId: string, autopay?: AutopayOutcome): Promise<void> {
  if (isDemoTenant(locationId)) return;
  try {
    const r = await loadReceipt(locationId, reservationId);
    if (!r || r.lines.length === 0) return;
    await pushToPerson(locationId, r.studentId, receiptPush({ reservationId: r.reservationId, total: money(r.totalCents), tail: r.tail, autopay: autopay && "card" in autopay ? { status: autopay.status, card: autopay.card } : autopay ? { status: autopay.status } : undefined }));
    const svc = createServiceClient();
    const [{ data: p }, { data: org }] = await Promise.all([
      svc.from("people").select("email, guardian_name, guardian_email, guardian_link_version").eq("id", r.studentId).eq("ghl_location_id", locationId).maybeSingle(),
      svc.from("organizations").select("contact_email").eq("tenant_key", locationId).maybeSingle(),
    ]);
    const to = (p?.email as string | null) ?? null;
    const guardianEmail = (p?.guardian_email as string | null) ?? null;
    if (!to && !guardianEmail) return;
    const rows: [string, string][] = [["Flight", fmtWhen(r.startMs, r.endMs, r.timezone)]];
    if (r.tail) rows.push(["Aircraft", r.tail]);
    if (r.cfiName) rows.push(["Instructor", r.cfiName]);
    if (r.hobbs) rows.push(["Hobbs", `${r.hobbs.start.toFixed(1)} → ${r.hobbs.end.toFixed(1)}`]);
    const first = r.studentName.split(" ")[0];
    let intro = `Thanks for flying, ${first}. This was charged to your account.`;
    let cta = { label: "View receipt", url: appUrl(`/receipt/${r.reservationId}`) };
    let paid = "";
    if (autopay?.status === "paid") {
      intro = `Thanks for flying, ${first}. Paid automatically with your ${autopay.card}.`;
      paid = `${money(autopay.amountCents)} · ${autopay.card}`;
    } else if (autopay?.status === "pending") {
      intro = `Thanks for flying, ${first}. Your ${autopay.card} is being charged.`;
    } else if (autopay?.status === "declined") {
      intro = `Thanks for flying, ${first}. ${autopay.message} (${autopay.card}), so this flight is on your account. Update your card in FlightLine to keep auto-pay on, or pay your balance there.`;
      cta = { label: "Update card", url: appUrl("/") };
    }
    const { html, text } = renderEmail({
      preheader: `Receipt · ${money(r.totalCents)}`,
      heading: `Receipt from ${r.schoolName}`,
      intro,
      rows: paid ? [...rows, ["Paid", paid]] : rows,
      lines: r.lines.map((l) => ({ label: l.description, amount: money(l.amountCents), strike: l.voided })),
      total: { label: "Total", amount: money(r.totalCents) },
      cta,
      outro: "Questions about a charge? Reply to this email or ask your school.",
      footer: `${r.schoolName} · sent by FlightLine`,
    });
    const tag = autopay?.status === "paid" ? " (paid)" : autopay?.status === "declined" ? " · card declined" : "";
    // "Questions about a charge? Reply to this email": replies go to the school.
    const subject = `Receipt: ${r.tail ? `${r.tail} · ` : ""}${money(r.totalCents)}${tag}`;
    const replyTo = (org?.contact_email as string | null) ?? undefined;
    if (to) await sendEmail({ to, subject, html, text, replyTo });
    // A copy for the parent/guardian (often the one paying), linking to their page instead of the student's sign-in.
    if (guardianEmail && guardianEmail.toLowerCase() !== to?.toLowerCase()) {
      const url = parentLinkFor(r.studentId, Number(p?.guardian_link_version ?? 1));
      const copy = renderEmail({
        preheader: `Receipt for ${r.studentName} · ${money(r.totalCents)}`,
        heading: `Receipt from ${r.schoolName}`,
        intro: `${first}'s flight was charged to their account.${autopay?.status === "paid" ? ` Paid automatically with ${autopay.card}.` : ""}`,
        rows: paid ? [...rows, ["Paid", paid]] : rows,
        lines: r.lines.map((l) => ({ label: l.description, amount: money(l.amountCents), strike: l.voided })),
        total: { label: "Total", amount: money(r.totalCents) },
        cta: { label: "See the account", url },
        outro: "Questions about a charge? Reply to this email.",
        footer: `${r.schoolName} · sent by FlightLine`,
      });
      await sendEmail({ to: guardianEmail, subject: `${first}: ${subject}`, html: copy.html, text: copy.text, replyTo });
    }
  } catch (e) {
    console.error("[email] receipt failed", e);
  }
}
