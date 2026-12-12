import { normalizePhone } from "@/lib/people/contact";

/**
 * Spreadsheet import, pure (runs in the browser for the preview and on the server again before saving).
 * Accepts a CSV file or cells pasted from Excel / Google Sheets (tab-separated).
 */
export const MAX_IMPORT_ROWS = 500;

/** Parses CSV/TSV text into rows of cells. Handles quotes, "" escapes, CRLF and newlines inside quotes. */
export function parseTable(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const delim = firstLine.includes("\t") ? "\t" : firstLine.includes(";") && !firstLine.includes(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.trim() === "") { quoted = true; cell = ""; }
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Finds the column for each field from header synonyms. Returns -1 when absent. */
function findColumns<K extends string>(header: string[], synonyms: Record<K, string[]>): Record<K, number> {
  const h = header.map(norm);
  const out = {} as Record<K, number>;
  for (const key of Object.keys(synonyms) as K[]) out[key] = h.findIndex((x) => synonyms[key].includes(x));
  return out;
}

// ------------------------------------------------------------------------------------ people
export type ImportRole = "student" | "cfi" | "dispatcher";
export type PersonImportRow = { line: number; fullName: string; email: string; phone: string; role: ImportRole; username: string };
export type ParsedRow<T> = { line: number; cells: Record<string, string>; value: T | null; error: string | null };
export type ParsedImport<T> = { rows: ParsedRow<T>[]; missing: string[]; tooMany: boolean };

const PEOPLE_COLUMNS = {
  name: ["name", "fullname", "studentname", "pilotname", "membername", "instructorname"],
  first: ["firstname", "first", "givenname", "fname"],
  last: ["lastname", "last", "surname", "familyname", "lname"],
  email: ["email", "emailaddress", "mail"],
  phone: ["phone", "phonenumber", "mobile", "mobilephone", "cell", "cellphone", "cellnumber", "mobilenumber", "telephone"],
  role: ["role", "type", "position", "usertype", "membertype"],
  username: ["username", "user", "login", "userid"],
};

export function parseRole(v: string, fallback: ImportRole): ImportRole | null {
  const s = norm(v);
  if (!s) return fallback;
  if (["student", "students", "pilot", "renter", "member", "studentpilot", "privatepilot"].includes(s)) return "student";
  if (["cfi", "cfii", "mei", "instructor", "flightinstructor", "instructors", "cfis"].includes(s)) return "cfi";
  if (["dispatcher", "dispatch", "frontdesk", "staff", "office"].includes(s)) return "dispatcher";
  return null;
}

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function parsePeople(text: string, defaultRole: ImportRole): ParsedImport<PersonImportRow> {
  const table = parseTable(text);
  if (table.length === 0) return { rows: [], missing: [], tooMany: false };
  const col = findColumns(table[0], PEOPLE_COLUMNS);
  const missing: string[] = [];
  if (col.name < 0 && col.first < 0) missing.push("Name (or First name and Last name)");
  if (col.email < 0) missing.push("Email");
  const body = table.slice(1, MAX_IMPORT_ROWS + 1);
  const seen = new Set<string>();
  const rows = body.map((r, i): ParsedRow<PersonImportRow> => {
    const get = (k: keyof typeof PEOPLE_COLUMNS) => (col[k] >= 0 ? r[col[k]] ?? "" : "");
    const fullName = (get("name") || [get("first"), get("last")].filter(Boolean).join(" ")).replace(/\s+/g, " ").trim();
    const email = get("email").toLowerCase();
    const cells = { Name: fullName, Email: email, Phone: get("phone"), Role: get("role") };
    const line = i + 2;
    const bad = (error: string): ParsedRow<PersonImportRow> => ({ line, cells, value: null, error });
    if (missing.length) return bad("Missing columns");
    if (!fullName) return bad("No name");
    if (fullName.length > 120) return bad("Name is too long");
    if (!email) return bad("No email");
    if (!EMAIL_RE.test(email) || email.length > 254) return bad("Email doesn't look right");
    if (seen.has(email)) return bad("Same email as an earlier row");
    const phone = normalizePhone(get("phone"));
    if (phone === null) return bad("Phone doesn't look right");
    const role = parseRole(get("role"), defaultRole);
    if (!role) return bad(`Unknown role "${get("role")}" (use student, instructor or dispatcher)`);
    seen.add(email);
    return { line, cells: { ...cells, Role: role === "cfi" ? "instructor" : role }, value: { line, fullName, email, phone, role, username: get("username").toLowerCase() }, error: null };
  });
  return { rows, missing, tooMany: table.length - 1 > MAX_IMPORT_ROWS };
}

/** "Jamie Lee Rivera" → "jrivera"; the server adds digits if it's taken. */
export function suggestUsername(fullName: string): string {
  const parts = fullName.toLowerCase().normalize("NFKD").replace(/[^a-z\s]/g, "").split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "pilot";
  const base = parts.length === 1 ? parts[0] : parts[0][0] + parts[parts.length - 1];
  return (base.length >= 3 ? base : (base + "pilot")).slice(0, 24);
}

// ---------------------------------------------------------------------------------- aircraft
export type AircraftImportRow = { line: number; tailNumber: string; makeModel: string | null; hobbs: number; tach: number; hourlyRateCents: number | null };

const AIRCRAFT_COLUMNS = {
  tail: ["tail", "tailnumber", "nnumber", "registration", "reg", "aircraft", "tailno", "ident"],
  model: ["makemodel", "model", "make", "type", "aircrafttype", "makeandmodel"],
  hobbs: ["hobbs", "currenthobbs", "hobbstime", "hobbshours"],
  tach: ["tach", "currenttach", "tachtime", "tachhours"],
  rate: ["rate", "hourlyrate", "price", "rateperhour", "hourly", "wetrate", "rentalrate"],
};

const num = (v: string): number | null => {
  const s = v.replace(/[$,\s]/g, "").replace(/\/(hr|hour)$/i, "");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

export function parseAircraft(text: string): ParsedImport<AircraftImportRow> {
  const table = parseTable(text);
  if (table.length === 0) return { rows: [], missing: [], tooMany: false };
  const col = findColumns(table[0], AIRCRAFT_COLUMNS);
  const missing = col.tail < 0 ? ["Tail number"] : [];
  const seen = new Set<string>();
  const rows = table.slice(1, MAX_IMPORT_ROWS + 1).map((r, i): ParsedRow<AircraftImportRow> => {
    const get = (k: keyof typeof AIRCRAFT_COLUMNS) => (col[k] >= 0 ? r[col[k]] ?? "" : "");
    const tail = get("tail").toUpperCase().replace(/\s/g, "");
    const cells = { Tail: tail, "Make / model": get("model"), Hobbs: get("hobbs"), Tach: get("tach"), Rate: get("rate") };
    const line = i + 2;
    const bad = (error: string): ParsedRow<AircraftImportRow> => ({ line, cells, value: null, error });
    if (missing.length) return bad("Missing columns");
    if (!/^[A-Z0-9-]{2,10}$/.test(tail)) return bad(tail ? "Tail number doesn't look right" : "No tail number");
    if (seen.has(tail)) return bad("Same tail as an earlier row");
    const hobbs = num(get("hobbs")); const tach = num(get("tach")); const rate = num(get("rate"));
    if (Number.isNaN(hobbs) || (hobbs ?? 0) < 0 || (hobbs ?? 0) > 999999) return bad("Hobbs isn't a number");
    if (Number.isNaN(tach) || (tach ?? 0) < 0 || (tach ?? 0) > 999999) return bad("Tach isn't a number");
    if (Number.isNaN(rate) || (rate ?? 0) < 0 || (rate ?? 0) > 100000) return bad("Rate isn't a dollar amount");
    seen.add(tail);
    const r1 = (n: number | null) => Math.round((n ?? 0) * 10) / 10;
    return { line, cells, value: { line, tailNumber: tail, makeModel: get("model").slice(0, 80) || null, hobbs: r1(hobbs), tach: r1(tach), hourlyRateCents: rate === null ? null : Math.round(rate * 100) }, error: null };
  });
  return { rows, missing, tooMany: table.length - 1 > MAX_IMPORT_ROWS };
}

export const PEOPLE_TEMPLATE = "Name,Email,Phone,Role\nJamie Rivera,jamie@example.com,(608) 555-0101,student\nSarah King,sarah@example.com,(608) 555-0102,instructor\n";
export const AIRCRAFT_TEMPLATE = "Tail,Make / model,Hobbs,Tach,Rate\nN172SP,Cessna 172S,2184.3,1850.1,165\nN28PA,Piper Archer,3120.0,2901.4,150\n";
