import { redirect } from "next/navigation";
import { requirePageSession, type Session } from "@/lib/session";
import { homeFor } from "@/lib/auth/landing";
import {
  createTeamMember,
  listTeamMembers,
  removeTeamMember,
  resolveOrganization,
  toggleMemberStatus,
  type UserProfileRecord,
} from "@/lib/saas/store";
import TeamManager from "@/components/team/TeamManager";

export const dynamic = "force-dynamic";

const canManageTeam = (s: Session) => s.appRole === "admin" || s.appRole === "dispatcher";

/** Re-checked inside every action: the role gate and the session's own organization, never client input. */
async function requireTeamManager(): Promise<{ session: Session; organizationId: string }> {
  const session = await requirePageSession("/team");
  if (!canManageTeam(session)) redirect(homeFor(session.appRole));
  const org = await resolveOrganization(session.locationId);
  return { session, organizationId: org?.id ?? session.locationId };
}

export default async function TeamPage() {
  const { organizationId } = await requireTeamManager();
  const members = await listTeamMembers(organizationId);

  async function addMemberAction(input: Omit<UserProfileRecord, "id" | "status">) {
    "use server";
    const ctx = await requireTeamManager();
    await createTeamMember({ ...input, organizationId: ctx.organizationId });
  }
  async function toggleStatusAction(id: string) {
    "use server";
    const ctx = await requireTeamManager();
    await toggleMemberStatus(ctx.organizationId, id);
  }
  async function removeMemberAction(id: string) {
    "use server";
    const ctx = await requireTeamManager();
    await removeTeamMember(ctx.organizationId, id);
  }

  return (
    <main className="mx-auto max-w-[110rem] space-y-4 p-3 md:p-4">
      <div><h1 className="text-xl font-bold text-ink">Users, Profiles & Alerts</h1><p className="text-sm text-ink-3">Create student, CFI, and dispatcher profiles, manage SMS/calendar preferences, or remove access.</p></div>
      <TeamManager organizationId={organizationId} initialMembers={members} onAddMember={addMemberAction} onToggleStatus={toggleStatusAction} onRemoveMember={removeMemberAction} />
    </main>
  );
}
