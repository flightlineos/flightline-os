import { KeyRound, UserRound } from "lucide-react";
import { requirePageSession } from "@/lib/session";
import { getMemberById, getOrganizationByTenantKey } from "@/lib/saas/store";
import PasswordForm from "@/components/account/PasswordForm";

export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { admin: "Admin", dispatcher: "Dispatcher", cfi: "Instructor (CFI)", student: "Student" };

/** Profile: who you're signed in as, and your password. */
export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  const session = await requirePageSession("/account");
  const { error, done } = await searchParams;
  const [member, org] = await Promise.all([
    session.memberId ? getMemberById(session.memberId).catch(() => null) : null,
    getOrganizationByTenantKey(session.locationId).catch(() => null),
  ]);
  const rows: [string, string | undefined][] = [
    ["Name", member?.fullName ?? session.name],
    ["Email", member?.email ?? session.email],
    ["Phone", member?.phoneE164 || undefined],
    ["Sign-in username", member?.username],
    ["Role", ROLE[session.appRole] ?? session.appRole],
    ["School", org?.name],
  ];
  return (
    <main className="mx-auto max-w-lg space-y-5 p-4 md:p-6">
      <h1 className="flex items-center gap-2 text-xl font-bold text-ink"><UserRound className="h-5 w-5 text-emerald-400" aria-hidden /> Profile</h1>

      <section aria-label="Your details" className="rounded-2xl border border-line bg-panel p-4">
        <dl className="divide-y divide-line text-sm">
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
              <dt className="text-ink-3">{k}</dt>
              <dd className="font-medium text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-ink-3">{session.appRole === "admin" ? "Need to change your name or email? Email support@flightlineos.com." : "Need to change your name or email? Ask your school."}</p>
      </section>

      <section id="password" aria-label="Password" className="scroll-mt-16 rounded-2xl border border-line bg-panel p-4">
        <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-ink"><KeyRound className="h-4 w-4 text-emerald-400" aria-hidden /> Password</h2>
        {session.memberId ? <PasswordForm error={error} done={done === "1"} /> : <p className="text-sm text-ink-3">Password changes aren&apos;t available for dev sessions.</p>}
      </section>
    </main>
  );
}
