// Pure endorsement rules (no server-only), shared by the server, the forms and the tests.
// Dates are YYYY-MM-DD strings in the school's timezone.

export type EndorsementKind =
  | "solo" | "solo_xc" | "solo_class_b" | "pre_solo_knowledge" | "knowledge_test"
  | "practical_test" | "flight_review" | "complex" | "high_performance" | "tailwheel" | "other";

type Validity = { days: number } | { calendarMonths: number } | null;

export const ENDORSEMENT_KINDS: { kind: EndorsementKind; label: string; reg: string; validity: Validity }[] = [
  { kind: "solo", label: "Solo flight", reg: "§61.87(n)", validity: { days: 90 } },
  { kind: "solo_xc", label: "Solo cross-country", reg: "§61.93", validity: null },
  { kind: "solo_class_b", label: "Solo in Class B airspace / airport", reg: "§61.95", validity: { days: 90 } },
  { kind: "pre_solo_knowledge", label: "Pre-solo knowledge test", reg: "§61.87(b)", validity: null },
  { kind: "knowledge_test", label: "Knowledge test", reg: "§61.35", validity: null },
  { kind: "practical_test", label: "Practical test (checkride)", reg: "§61.39", validity: { calendarMonths: 2 } },
  { kind: "flight_review", label: "Flight review", reg: "§61.56", validity: { calendarMonths: 24 } },
  { kind: "complex", label: "Complex airplane", reg: "§61.31(e)", validity: null },
  { kind: "high_performance", label: "High-performance airplane", reg: "§61.31(f)", validity: null },
  { kind: "tailwheel", label: "Tailwheel airplane", reg: "§61.31(i)", validity: null },
  { kind: "other", label: "Other", reg: "", validity: null },
];

export const KIND_KEYS = ENDORSEMENT_KINDS.map((k) => k.kind) as [EndorsementKind, ...EndorsementKind[]];

export function kindInfo(kind: EndorsementKind) {
  return ENDORSEMENT_KINDS.find((k) => k.kind === kind) ?? ENDORSEMENT_KINDS[ENDORSEMENT_KINDS.length - 1];
}

const pad = (n: number) => String(n).padStart(2, "0");
const toStr = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };

export const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parse(s).getTime()) && toStr(parse(s)) === s;

export function addDays(date: string, days: number): string {
  const d = parse(date);
  d.setUTCDate(d.getUTCDate() + days);
  return toStr(d);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000);
}

/** Suggested last valid day. Days: issued + N. Calendar months: last day of the Nth month after issue. */
export function defaultExpiry(kind: EndorsementKind, issuedOn: string): string | null {
  const v = kindInfo(kind).validity;
  if (!v || !isDate(issuedOn)) return null;
  if ("days" in v) return addDays(issuedOn, v.days);
  const d = parse(issuedOn);
  return toStr(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + v.calendarMonths + 1, 0)));
}

export type EndorsementRecord = {
  id: string;
  studentId: string;
  kind: EndorsementKind;
  label: string | null;
  aircraft: string | null;
  issuedOn: string;
  expiresOn: string | null;
  cfiName: string | null;
  notes: string | null;
  revoked: boolean;
};

export function endorsementTitle(e: Pick<EndorsementRecord, "kind" | "label">): string {
  return e.kind === "other" && e.label ? e.label : kindInfo(e.kind).label;
}

/** Valid on `date`: not revoked, issued on/before it, and not past its last valid day. */
export function validOn(e: Pick<EndorsementRecord, "issuedOn" | "expiresOn" | "revoked">, date: string): boolean {
  return !e.revoked && e.issuedOn <= date && (e.expiresOn === null || date <= e.expiresOn);
}

const SOON_DAYS = 14;

export type CurrencyItem = {
  key: "solo" | "medical";
  /** ok: current; soon: expires within 14 days of today; expired: blocks solo on that date; missing: nothing on file. */
  state: "ok" | "soon" | "expired" | "missing";
  /** Last valid day of the best current record (or of the latest expired one). */
  expiresOn: string | null;
};

export type SoloCheck = {
  /** A reason solo is not allowed on that date (expired record on file), or null. */
  block: string | null;
  /** Short board/sheet labels for things to fix soon or record. */
  warnings: string[];
  solo: CurrencyItem;
  medical: CurrencyItem;
};

const fmt = (date: string) => {
  const d = parse(date);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
};

/** Solo endorsement status as of `date` (the flight's local date), with "soon" measured from `today`. */
export function soloStatus(endorsements: EndorsementRecord[], date: string, today: string): CurrencyItem {
  const solos = endorsements.filter((e) => e.kind === "solo" && !e.revoked);
  if (solos.length === 0) return { key: "solo", state: "missing", expiresOn: null };
  const valid = solos.filter((e) => validOn(e, date));
  if (valid.length === 0) {
    const latest = solos.map((e) => e.expiresOn).filter((x): x is string => !!x).sort().pop() ?? null;
    return { key: "solo", state: "expired", expiresOn: latest };
  }
  if (valid.some((e) => e.expiresOn === null)) return { key: "solo", state: "ok", expiresOn: null };
  const best = valid.map((e) => e.expiresOn as string).sort().pop() as string;
  return { key: "solo", state: daysBetween(today, best) <= SOON_DAYS ? "soon" : "ok", expiresOn: best };
}

export function medicalStatus(medicalExpiresAt: string | null, date: string, today: string): CurrencyItem {
  if (!medicalExpiresAt || !isDate(medicalExpiresAt)) return { key: "medical", state: "missing", expiresOn: null };
  if (date > medicalExpiresAt) return { key: "medical", state: "expired", expiresOn: medicalExpiresAt };
  return { key: "medical", state: daysBetween(today, medicalExpiresAt) <= SOON_DAYS ? "soon" : "ok", expiresOn: medicalExpiresAt };
}

/**
 * Whether a student may fly solo on `date`. Blocks only on what's known to be expired. Nothing on file
 * is a warning, so a school that hasn't entered its endorsements yet isn't locked out of solo flights.
 */
export function checkSolo(input: { studentName: string; endorsements: EndorsementRecord[]; medicalExpiresAt: string | null; date: string; today: string }): SoloCheck {
  const solo = soloStatus(input.endorsements, input.date, input.today);
  const medical = medicalStatus(input.medicalExpiresAt, input.date, input.today);
  const first = input.studentName.split(/\s+/)[0] || "This student";
  let block: string | null = null;
  if (solo.state === "expired") {
    block = solo.expiresOn
      ? `${first}'s solo endorsement ${solo.expiresOn < input.today ? "expired" : "expires"} ${fmt(solo.expiresOn)}, before this flight. A CFI can renew it on the Training page.`
      : `${first} has no current solo endorsement for this date. A CFI can renew it on the Training page.`;
  } else if (medical.state === "expired") {
    block = `${first}'s medical ${medical.expiresOn! < input.today ? "expired" : "expires"} ${fmt(medical.expiresOn!)}, before this flight. Update it on the People page.`;
  }
  const warnings: string[] = [];
  if (solo.state === "expired") warnings.push("Solo endorsement expired");
  else if (solo.state === "missing") warnings.push("No solo endorsement on file");
  else if (solo.state === "soon") warnings.push(`Solo endorsement expires ${fmt(solo.expiresOn!)}`);
  if (medical.state === "expired") warnings.push("Medical expired");
  else if (medical.state === "soon") warnings.push(`Medical expires ${fmt(medical.expiresOn!)}`);
  return { block, warnings, solo, medical };
}
