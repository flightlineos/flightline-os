import "server-only";
import fs from "node:fs";
import path from "node:path";
import { buildReservationIcs } from "./ics";

export type BookingLifecycleEvent = "BOOKED" | "UPDATED" | "WEATHER_HOLD" | "CANCELED";

export type BookingAlertRecipient = {
  fullName: string;
  email?: string;
  phoneE164?: string;
  smsEnabled?: boolean;
  calendarInvitesEnabled?: boolean;
};

export type DispatchBookingAlertInput = {
  event: BookingLifecycleEvent;
  reservationId: string;
  sequence?: number;
  schoolName: string;
  airportIcao: string;
  tailNumber: string;
  flightType: string;
  startIso: string;
  endIso: string;
  weatherNote?: string;
  recipients: BookingAlertRecipient[];
};

export type NotificationOutboxEntry = {
  timestamp: string;
  channel?: string;
  event?: string;
  to?: string;
  recipient?: string;
  subject?: string;
  body?: string;
  deliveredViaProvider?: boolean;
};

const OUTBOX_PATH = path.join(process.cwd(), ".data", "notification_outbox.json");

function logOutbox(entry: NotificationOutboxEntry) {
  try {
    fs.mkdirSync(path.dirname(OUTBOX_PATH), { recursive: true });
    const existing = fs.existsSync(OUTBOX_PATH)
      ? (JSON.parse(fs.readFileSync(OUTBOX_PATH, "utf8")) as NotificationOutboxEntry[])
      : [];
    existing.unshift(entry);
    fs.writeFileSync(OUTBOX_PATH, JSON.stringify(existing.slice(0, 100), null, 2));
  } catch {}
}

export function listNotificationOutbox(): NotificationOutboxEntry[] {
  try {
    if (!fs.existsSync(OUTBOX_PATH)) return [];
    return JSON.parse(fs.readFileSync(OUTBOX_PATH, "utf8")) as NotificationOutboxEntry[];
  } catch {
    return [];
  }
}

function formatUtcWindow(startIso: string, endIso: string): string {
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return `${startIso} - ${endIso}`;
  return `${s.toISOString().slice(0, 10)} ${s.toISOString().slice(11, 16)}Z-${e.toISOString().slice(11, 16)}Z`;
}

function buildSmsText(input: DispatchBookingAlertInput): string {
  const win = formatUtcWindow(input.startIso, input.endIso);
  if (input.event === "BOOKED") {
    return `${input.schoolName}: Confirmed ${input.flightType} in ${input.tailNumber} at ${input.airportIcao} (${win}).`;
  }
  if (input.event === "UPDATED") {
    return `${input.schoolName}: Schedule updated for ${input.tailNumber} at ${input.airportIcao} -> ${win}.`;
  }
  if (input.event === "WEATHER_HOLD") {
    const note = input.weatherNote ? ` (${input.weatherNote})` : "";
    return `${input.schoolName} WX HOLD: ${input.tailNumber} at ${input.airportIcao} (${win}) flagged RED${note}. Check dispatch.`;
  }
  return `${input.schoolName}: Canceled ${input.flightType} in ${input.tailNumber} at ${input.airportIcao} (${win}).`;
}

async function sendTwilioSms(to: string, body: string): Promise<boolean> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!sid || !token || !from) return false;

  const auth = Buffer.from(`${sid}:${token}`).toString("base64");
  const params = new URLSearchParams({ To: to, From: from, Body: body });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });
  return res.ok;
}

async function sendResendCalendarEmail(params: {
  to: string;
  subject: string;
  text: string;
  icsContent: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL || "dispatch@flightlineos.com";
  if (!apiKey) return false;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: params.subject,
      text: params.text,
      attachments: [
        {
          filename: "flight-invite.ics",
          content: Buffer.from(params.icsContent, "utf8").toString("base64"),
          content_type: "text/calendar; charset=utf-8; method=REQUEST",
        },
      ],
    }),
  });
  return res.ok;
}

export async function dispatchBookingNotifications(input: DispatchBookingAlertInput): Promise<void> {
  const smsBody = buildSmsText(input);
  const method = input.event === "CANCELED" ? "CANCEL" : "REQUEST";
  const prefix = input.event === "WEATHER_HOLD" ? "[WX HOLD] " : "";
  const title = `${prefix}${input.flightType} · ${input.tailNumber} (${input.airportIcao})`;
  const timestamp = new Date().toISOString();

  for (const recipient of input.recipients) {
    if (recipient.smsEnabled !== false && recipient.phoneE164) {
      const sent = await sendTwilioSms(recipient.phoneE164, smsBody);
      logOutbox({
        timestamp,
        channel: "sms",
        event: input.event,
        to: recipient.phoneE164,
        recipient: recipient.fullName,
        body: smsBody,
        deliveredViaProvider: sent,
      });
    }

    if (recipient.calendarInvitesEnabled !== false && recipient.email) {
      const ics = buildReservationIcs({
        reservationId: input.reservationId,
        sequence: input.sequence ?? 0,
        method,
        title,
        description: smsBody,
        locationIcao: input.airportIcao,
        startIso: input.startIso,
        endIso: input.endIso,
        organizerEmail: process.env.RESEND_FROM_EMAIL || "dispatch@flightlineos.com",
        attendeeEmail: recipient.email,
        attendeeName: recipient.fullName,
      });

      const sent = await sendResendCalendarEmail({
        to: recipient.email,
        subject: title,
        text: smsBody,
        icsContent: ics,
      });

      logOutbox({
        timestamp,
        channel: "calendar_email",
        event: input.event,
        to: recipient.email,
        recipient: recipient.fullName,
        subject: title,
        body: smsBody,
        deliveredViaProvider: sent,
      });
    }
  }
}
