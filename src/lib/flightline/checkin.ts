import "server-only";
import fs from "node:fs";
import path from "node:path";

export type FlightCheckinInput = {
  reservationId: string;
  organizationId: string;
  tailNumber: string;
  hobbsStart: number;
  hobbsEnd: number;
  tachStart: number;
  tachEnd: number;
  next100HourDueTach: number;
  squawkNotes?: string;
};

export type FlightCheckinRecord = {
  id: string;
  completedAt: string;
  reservationId: string;
  organizationId: string;
  tailNumber: string;
  hobbsDelta: number;
  tachDelta: number;
  tachEnd: number;
  hoursUntil100Hr: number;
  maintenanceAlert: "OK" | "DUE_SOON" | "OVERDUE";
  squawkNotes?: string;
};

const CHECKINS_PATH = path.join(process.cwd(), ".data", "flight_checkins.json");

function roundTenths(n: number): number {
  return Math.round(n * 10) / 10;
}

export function listFlightCheckins(organizationId?: string): FlightCheckinRecord[] {
  try {
    if (!fs.existsSync(CHECKINS_PATH)) return [];
    const items = JSON.parse(fs.readFileSync(CHECKINS_PATH, "utf8")) as FlightCheckinRecord[];
    return organizationId ? items.filter((i) => i.organizationId === organizationId) : items;
  } catch {
    return [];
  }
}

export function recordFlightCheckin(input: FlightCheckinInput): FlightCheckinRecord {
  const hobbsDelta = Math.max(0, roundTenths(input.hobbsEnd - input.hobbsStart));
  const tachDelta = Math.max(0, roundTenths(input.tachEnd - input.tachStart));
  const hoursUntil100Hr = roundTenths(input.next100HourDueTach - input.tachEnd);

  let maintenanceAlert: FlightCheckinRecord["maintenanceAlert"] = "OK";
  if (hoursUntil100Hr <= 0) {
    maintenanceAlert = "OVERDUE";
  } else if (hoursUntil100Hr <= 10) {
    maintenanceAlert = "DUE_SOON";
  }

  const record: FlightCheckinRecord = {
    id: `chk_${Date.now().toString(36)}`,
    completedAt: new Date().toISOString(),
    reservationId: input.reservationId,
    organizationId: input.organizationId,
    tailNumber: input.tailNumber.trim().toUpperCase(),
    hobbsDelta,
    tachDelta,
    tachEnd: input.tachEnd,
    hoursUntil100Hr,
    maintenanceAlert,
    squawkNotes: input.squawkNotes?.trim() || undefined,
  };

  try {
    fs.mkdirSync(path.dirname(CHECKINS_PATH), { recursive: true });
    const existing = listFlightCheckins();
    existing.unshift(record);
    fs.writeFileSync(CHECKINS_PATH, JSON.stringify(existing.slice(0, 200), null, 2));
  } catch {}

  return record;
}
