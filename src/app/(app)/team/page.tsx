import { requirePageSession } from "@/lib/session";
import { createTeamMember, listTeamMembers, removeTeamMember, toggleMemberStatus, type UserProfileRecord } from "@/lib/saas/store";
import TeamManager from "@/components/team/TeamManager";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const session = await requirePageSession("/team");
  const members = await listTeamMembers(session.locationId);

  async function addMemberAction(input: Omit<UserProfileRecord, "id" | "status">) { "use server"; await requirePageSession("/team"); await createTeamMember(input); }
  async function toggleStatusAction(id: string) { "use server"; await requirePageSession("/team"); await toggleMemberStatus(id); }
  async function removeMemberAction(id: string) { "use server"; await requirePageSession("/team"); await removeTeamMember(id); }

  return (
    <main className="mx-auto max-w-[110rem] space-y-4 p-3 md:p-4">
      <div><h1 className="text-xl font-bold text-ink">Users, Profiles & Alerts</h1><p className="text-sm text-ink-3">Create student, CFI, and dispatcher profiles, manage SMS/calendar preferences, or remove access.</p></div>
      <TeamManager organizationId={session.locationId} initialMembers={members} onAddMember={addMemberAction} onToggleStatus={toggleStatusAction} onRemoveMember={removeMemberAction} />
    </main>
  );
}
