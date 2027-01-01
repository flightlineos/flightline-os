import { z } from "zod";

/**
 * Phone numbers as people type them ("(608) 555-1234", "608.555.1234", "+44 20 7946 0958") →
 * E.164 ("+16085551234"). 10 digits are treated as US/Canada. Returns null when it isn't a phone number.
 */
export function normalizePhone(input: string): string | null {
  const s = input.trim();
  if (!s) return "";
  if (!/^[+\d\s().-]+$/.test(s)) return null;
  const digits = s.replace(/\D/g, "");
  if (s.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/** "+16085551234" → "(608) 555-1234"; other countries stay in E.164. */
export function formatPhone(e164: string | null | undefined): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164 ?? "");
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164 ?? "";
}

const Phone = z.string().max(40).transform((v, ctx) => {
  const p = normalizePhone(v);
  if (p === null) { ctx.addIssue({ code: "custom", message: "Enter a phone number like (608) 555-1234" }); return z.NEVER; }
  return p;
});
const Name = z.string().trim().min(1, "Enter a name").max(120, "That name is too long");

/** What a person can change on their own profile. An empty phone clears it. */
export const OwnDetailsSchema = z.object({ fullName: Name, phone: Phone });

/** What the school can change on the People page (email is required: it's where resets and receipts go). */
export const ContactDetailsSchema = z.object({
  fullName: Name,
  email: z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email")),
  phone: Phone,
});
/** Medical class and expiration for students and instructors. An empty date clears it. */
export const MEDICAL_CLASSES = ["1st Class", "2nd Class", "3rd Class", "BasicMed", "None yet"] as const;
export const MedicalSchema = z.object({
  medicalClass: z.union([z.enum(MEDICAL_CLASSES), z.literal("")]),
  medicalExpiresAt: z.union([z.iso.date("Enter a real date"), z.literal("")]),
});
export type MedicalDetails = z.infer<typeof MedicalSchema>;
export type ContactDetails = z.infer<typeof ContactDetailsSchema>;
