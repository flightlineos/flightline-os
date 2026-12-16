import { Bell, KeyRound, UserRound } from "lucide-react";
import { requirePageSession } from "@/lib/session";
import { getMemberById, getOrganizationByTenantKey } from "@/lib/saas/store";
import PasswordForm from "@/components/account/PasswordForm";
import { updateMyDetails } from "./actions";
import { formatPhone } from "@/lib/people/contact";
import NotificationsSetup from "@/components/push/NotificationsSetup";
import { isDemoTenant } from "@/lib/demo/tenant";
import CalendarCard from "@/components/account/CalendarCard";
import { loadMyCalendar } from "@/lib/calendar/load";

export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { admin: "Admin", dispatcher: "Dispatcher", cfi: "Instructor (CFI)", student: "Student" };

/** Profile: who you're signed in as, and your password. */
export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ error?: string; done?: string; saved?: string; detailsError?: string }> }) {
  const session = await requirePageSession("/account");
  const { error, done, saved, detailsError } = await searchParams;
  const [member, org, cal] = await Promise.all([
    session.memberId ? getMemberById(session.memberId).catch(() => null) : null,
    getOrganizationByTenantKey(session.locationId).catch(() => null),
    loadMyCalendar(session.locationId, session.userId).catch((e) => { console.error("[account] calendar read failed", e); return null; }),
  ]);
  const rows: [string, string | undefined][] = [
    ["Email", member?.email ?? session.email],
    ["Sign-in username", member?.username],
    ["Role", ROLE[session.appRole] ?? session.appRole],
    ["School", org?.name],
  ];
  return (
    <main className="mx-auto max-w-lg space-y-5 p-4 md:p-6">
      <h1 className="flex items-center gap-2 text-xl font-bold text-ink"><UserRound className="h-5 w-5 text-emerald-400" aria-hidden /> Profile</h1>

      <section aria-label="Your details" className="rounded-2xl border border-line bg-panel p-4">
        {member && (
          <form action={updateMyDetails} className="mb-3 space-y-3 border-b border-line pb-4">
            {detailsError && <p role="alert" className="rounded-lg bg-red-950/60 p-3 text-sm text-red-200">{detailsError}</p>}
            {saved === "1" && <p role="status" className="rounded-lg bg-emerald-500/15 p-3 text-sm text-emerald-200">Saved.</p>}
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-ink-2">Name</span>
              <input name="fullName" defaultValue={member.fullName} required maxLength={120} autoComplete="name" className="h-12 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink focus:border-emerald-400 focus:outline-none" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-ink-2">Mobile phone</span>
              <input name="phone" type="tel" defaultValue={formatPhone(member.phoneE164)} placeholder="(608) 555-1234" autoComplete="tel" className="h-12 w-full rounded-lg border border-line bg-canvas px-3 font-mono text-sm text-ink focus:border-emerald-400 focus:outline-none" />
            </label>
            <button type="submit" className="min-h-[44px] rounded-lg bg-emerald-500 px-5 text-sm font-semibold text-canvas hover:bg-emerald-400">Save details</button>
          </form>
        )}
        <dl className="divide-y divide-line text-sm">
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
              <dt className="text-ink-3">{k}</dt>
              <dd className="font-medium text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-ink-3">{session.appRole === "admin" ? "Change anyone's email, including your own, on the People page." : "Need a different email? Ask your school to update it."}</p>
      </section>

      {cal && <CalendarCard cal={cal} />}

      {!isDemoTenant(session.locationId) && (
        <section id="notifications" aria-label="Notifications" className="scroll-mt-16 rounded-2xl border border-line bg-panel p-4">
          <h2 className="mb-2 flex items-center gap-2 text-base font-bold text-ink"><Bell className="h-4 w-4 text-emerald-400" aria-hidden /> App &amp; notifications</h2>
          <NotificationsSetup />
        </section>
      )}

      <section id="password" aria-label="Password" className="scroll-mt-16 rounded-2xl border border-line bg-panel p-4">
        <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-ink"><KeyRound className="h-4 w-4 text-emerald-400" aria-hidden /> Password</h2>
        {session.memberId ? <PasswordForm error={error} done={done === "1"} /> : <p className="text-sm text-ink-3">Password changes aren&apos;t available for dev sessions.</p>}
      </section>
    </main>
  );
}
