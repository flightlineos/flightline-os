import { redirect } from "next/navigation";
import { requirePageSession, type Session } from "@/lib/session";
import { homeFor } from "@/lib/auth/landing";
import { PasswordSchema, UsernameSchema, hashPassword } from "@/lib/auth/password";
import {
  StoreError,
  createTeamMember,
  listTeamMembers,
  removeTeamMember,
  resolveOrganization,
  setMemberPassword,
  toggleMemberStatus,
  type UserProfileRecord,
  syncAllMembersToDispatch,
  getOrganizationById,
  getMemberById,
  updateMemberDetails,
} from "@/lib/saas/store";
import { ContactDetailsSchema, MedicalSchema, type MedicalDetails, normalizePhone } from "@/lib/people/contact";
import crypto from "node:crypto";
import { z } from "zod";
import { isUsernameTaken } from "@/lib/saas/store";
import { createInviteLinkForMember } from "@/lib/auth/reset";
import { welcomeEmailMessage } from "@/lib/email/account";
import { sendEmailBatch, type EmailMessage } from "@/lib/email/send";
import { suggestUsername, type PersonImportRow } from "@/lib/import/table";
import { after } from "next/server";
import { sendWelcomeEmail } from "@/lib/email/account";
import { withSignedDocumentLinks } from "@/lib/people/documents";
import TeamManager, { type TeamActionResult } from "@/components/team/TeamManager";
import type { ImportResult } from "@/components/import/SpreadsheetImport";
import { isDemoTenant } from "@/lib/demo/tenant";

export const dynamic = "force-dynamic";

function failure(e: unknown): TeamActionResult {
  if (e instanceof StoreError) {
    if (e.code === "USERNAME_TAKEN") return { ok: false, error: "That username is taken. Try another." };
    if (e.code === "EMAIL_TAKEN") return { ok: false, error: "That email already has a Flightline account." };
    if (e.code === "NOT_FOUND") return { ok: false, error: "That person isn't in your school." };
  }
  console.error("[team]", e);
  return { ok: false, error: "Couldn't save. Try again in a moment." };
}

const canManageTeam = (s: Session) => s.appRole === "admin" || s.appRole === "dispatcher";

/** Re-checked inside every action: the role gate and the session's own organization, never client input. */
async function requireTeamManager(): Promise<{ session: Session; organizationId: string }> {
  const session = await requirePageSession("/team");
  if (!canManageTeam(session)) redirect(homeFor(session.appRole));
  const org = await resolveOrganization(session.locationId);
  return { session, organizationId: org?.id ?? session.locationId };
}

/**
 * Dispatchers manage everyone except admins: resetting an admin's password or email would let them
 * take over the admin account. Also confirms the person belongs to this school.
 */
async function blockedFor(ctx: { session: Session; organizationId: string }, memberId: string): Promise<TeamActionResult | null> {
  const target = await getMemberById(memberId).catch(() => null);
  if (!target || target.organizationId !== ctx.organizationId) return { ok: false, error: "That person isn't in your school." };
  if (target.role === "admin" && ctx.session.appRole !== "admin") return { ok: false, error: "Only an admin can change another admin's account." };
  return null;
}

export default async function TeamPage() {
  const { session, organizationId } = await requireTeamManager();
  // Make sure everyone on the team is bookable on Dispatch (also backfills older members).
  await syncAllMembersToDispatch(organizationId);
  const members = await withSignedDocumentLinks(await listTeamMembers(organizationId), session.locationId);

  async function addMemberAction(
    input: Omit<UserProfileRecord, "id" | "status"> & { temporaryPassword: string }
  ): Promise<TeamActionResult> {
    "use server";
    const ctx = await requireTeamManager();
    const { temporaryPassword, ...profile } = input;
    if (!["student", "cfi", "dispatcher", "admin"].includes(profile.role)) return { ok: false, error: "Pick a role." };
    if (profile.role === "admin" && ctx.session.appRole !== "admin") return { ok: false, error: "Only an admin can add another admin." };
    const phone = normalizePhone(profile.phoneE164 ?? "");
    if (phone === null) return { ok: false, error: "Enter a phone number like (608) 555-1234, or leave it blank." };
    const username = UsernameSchema.safeParse(profile.username);
    if (!username.success) return { ok: false, error: username.error.issues[0]?.message ?? "Invalid username" };
    const pw = PasswordSchema.safeParse(temporaryPassword);
    if (!pw.success) return { ok: false, error: pw.error.issues[0]?.message ?? "Invalid password" };
    try {
      // Document fields must be files this school uploaded (see /api/people/documents).
      const ownDoc = (v: string | undefined) => (v && v.startsWith(`${ctx.session.locationId}/`) && !v.includes("..") ? v : undefined);
      const member = await createTeamMember({
        ...profile,
        phoneE164: phone,
        medicalDocUrl: ownDoc(profile.medicalDocUrl),
        driverLicenseDocUrl: ownDoc(profile.driverLicenseDocUrl),
        organizationId: ctx.organizationId,
        username: username.data,
        passwordHash: await hashPassword(pw.data),
        mustChangePassword: true,
      });
      if (member.email) {
        const org = await getOrganizationById(ctx.organizationId);
        const welcome = { to: member.email, name: member.fullName, schoolName: org?.name ?? "your flight school", username: username.data, role: member.role };
        if (!isDemoTenant(ctx.session.locationId)) try { after(() => sendWelcomeEmail(welcome)); } catch (e) { console.error("[email] could not schedule welcome", e); }
      }
      return { ok: true };
    } catch (e) {
      return failure(e);
    }
  }
  async function resetPasswordAction(id: string, temporaryPassword: string): Promise<TeamActionResult> {
    "use server";
    const ctx = await requireTeamManager();
    const pw = PasswordSchema.safeParse(temporaryPassword);
    if (!pw.success) return { ok: false, error: pw.error.issues[0]?.message ?? "Invalid password" };
    const blocked = await blockedFor(ctx, id);
    if (blocked) return blocked;
    try {
      await setMemberPassword(ctx.organizationId, id, await hashPassword(pw.data), true);
      return { ok: true };
    } catch (e) {
      return failure(e);
    }
  }
  async function toggleStatusAction(id: string): Promise<TeamActionResult> {
    "use server";
    const ctx = await requireTeamManager();
    if (id === ctx.session.memberId) return { ok: false, error: "You can't suspend yourself." };
    const blocked = await blockedFor(ctx, id);
    if (blocked) return blocked;
    try {
      await toggleMemberStatus(ctx.organizationId, id);
      return { ok: true };
    } catch (e) {
      return failure(e);
    }
  }
  async function removeMemberAction(id: string): Promise<TeamActionResult> {
    "use server";
    const ctx = await requireTeamManager();
    if (id === ctx.session.memberId) return { ok: false, error: "You can't remove yourself." };
    const blocked = await blockedFor(ctx, id);
    if (blocked) return blocked;
    try {
      await removeTeamMember(ctx.organizationId, id);
      return { ok: true };
    } catch (e) {
      return failure(e);
    }
  }

  async function updateMemberAction(id: string, input: { fullName: string; email: string; phone: string; medical?: MedicalDetails }): Promise<TeamActionResult> {
    "use server";
    const ctx = await requireTeamManager();
    const p = ContactDetailsSchema.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the details and try again." };
    const med = input.medical ? MedicalSchema.safeParse(input.medical) : null;
    if (med && !med.success) return { ok: false, error: med.error.issues[0]?.message ?? "Check the medical date and try again." };
    const blocked = await blockedFor(ctx, id);
    if (blocked) return blocked;
    try {
      await updateMemberDetails(ctx.organizationId, id, { fullName: p.data.fullName, email: p.data.email, phoneE164: p.data.phone, medical: med?.data });
      return { ok: true };
    } catch (e) {
      return failure(e);
    }
  }

  async function importPeopleAction(rows: PersonImportRow[], sendInvites: boolean): Promise<ImportResult[]> {
    "use server";
    const ctx = await requireTeamManager();
    const Row = z.object({ line: z.number().int(), fullName: z.string(), email: z.string(), phone: z.string(), role: z.enum(["student", "cfi", "dispatcher"]), username: z.string().max(64) });
    const list = z.array(Row).max(50).safeParse(rows);
    if (!list.success) return [{ line: 0, status: "error", message: "Couldn't read those rows. Try again." }];
    const org = await getOrganizationById(ctx.organizationId);
    const results: ImportResult[] = [];
    const emails: EmailMessage[] = [];
    for (const r of list.data) {
      const d = ContactDetailsSchema.safeParse({ fullName: r.fullName, email: r.email, phone: r.phone });
      if (!d.success) { results.push({ line: r.line, status: "error", message: d.error.issues[0]?.message ?? "Check this row" }); continue; }
      try {
        // Their own username if it's valid and free, otherwise one made from their name.
        const wanted = UsernameSchema.safeParse(r.username);
        let username = wanted.success && !(await isUsernameTaken(wanted.data)) ? wanted.data : "";
        if (!username) {
          const base = suggestUsername(d.data.fullName);
          for (let n = 0; n < 50 && !username; n++) {
            const candidate = n === 0 ? base : `${base}${n + 1}`;
            if (!(await isUsernameTaken(candidate))) username = candidate;
          }
        }
        if (!username) { results.push({ line: r.line, status: "error", message: "Couldn't pick a username" }); continue; }
        // Nobody knows this password; they set their own from the welcome link (or Forgot password).
        const member = await createTeamMember({
          organizationId: ctx.organizationId, fullName: d.data.fullName, email: d.data.email, phoneE164: d.data.phone, role: r.role,
          username, passwordHash: await hashPassword(crypto.randomBytes(24).toString("base64url")), mustChangePassword: false,
          smsEnabled: true, calendarInvitesEnabled: true, certificateNumber: "", medicalExpiresAt: "",
        });
        results.push({ line: r.line, status: "created", message: `Username ${username}` });
        if (sendInvites) {
          const url = await createInviteLinkForMember(member.id);
          if (url) emails.push(welcomeEmailMessage({ to: member.email, name: member.fullName, schoolName: org?.name ?? "your flight school", username, role: member.role, setPasswordUrl: url }));
        }
      } catch (e) {
        const f = failure(e);
        results.push({ line: r.line, status: "skipped", message: !f.ok && f.error.startsWith("That email") ? "Already has a Flightline account" : !f.ok ? f.error : "Couldn't add" });
      }
    }
    if (emails.length && !isDemoTenant(ctx.session.locationId)) { try { after(() => sendEmailBatch(emails)); } catch (e) { console.error("[import] could not schedule invites", e); } }
    if (results.some((x) => x.status === "created")) await syncAllMembersToDispatch(ctx.organizationId);
    return results;
  }

  return (
    <main className="mx-auto max-w-[110rem] space-y-4 p-3 md:p-4">
      <div><h1 className="text-xl font-bold text-ink">Users, Profiles & Alerts</h1><p className="text-sm text-ink-3">Add students, instructors and staff, update their details, or remove access.</p></div>
      <TeamManager organizationId={organizationId} initialMembers={members} onAddMember={addMemberAction} onToggleStatus={toggleStatusAction} onRemoveMember={removeMemberAction} onResetPassword={resetPasswordAction} onUpdateMember={updateMemberAction} canAddAdmin={session.appRole === "admin"} onImportPeople={importPeopleAction} />
    </main>
  );
}
