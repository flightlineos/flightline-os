import type { Metadata } from "next";
import Link from "next/link";
import { FileSpreadsheet, Plane, Send, UserCheck } from "lucide-react";
import SetupHelpForm from "@/components/setup/SetupHelpForm";
import { isDemoTenant } from "@/lib/demo/tenant";
import { getOrganizationByTenantKey } from "@/lib/saas/store";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  alternates: { canonical: "/setup-help" },
  title: "We'll set it up for you · FlightLine OS",
  description: "Send us your student list and fleet in any format. We'll put them into FlightLine for you.",
};

const STEPS = [
  { icon: FileSpreadsheet, text: "Send whatever you have: a spreadsheet, an export from your old software, even a photo of a printed list." },
  { icon: UserCheck, text: "We add your students, instructors and airplanes, with their rates." },
  { icon: Send, text: "We email you when it's done. Your students get their sign-in when you're ready." },
];

export default async function SetupHelpPage() {
  const session = await readSession().catch(() => null);
  const real = session && !isDemoTenant(session.locationId) ? session : null;
  const org = real ? await getOrganizationByTenantKey(real.locationId) : null;
  return (
    <main className="min-h-dvh bg-canvas text-ink">
      <header className="border-b border-line bg-panel/70">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <Link href="/" className="flex items-center gap-2 font-bold tracking-tight"><Plane className="h-5 w-5 text-emerald-400" aria-hidden /> FlightLine OS</Link>
          {real ? <Link href="/dispatch" className="text-xs font-semibold text-ink-2 hover:text-ink">Back to FlightLine</Link> : <Link href="/trial" className="text-xs font-semibold text-ink-2 hover:text-ink">Start a free trial</Link>}
        </div>
      </header>
      <div className="mx-auto max-w-2xl px-4 py-10 md:py-14">
        <div className="text-center">
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">We&apos;ll set it up for you</h1>
          <p className="mx-auto mt-3 max-w-lg text-ink-2">Switching shouldn&apos;t cost you a week of typing. Send us your lists in any format and we&apos;ll put them into FlightLine.</p>
        </div>
        <ol className="my-8 space-y-3">
          {STEPS.map((s, i) => (
            <li key={i} className="flex items-start gap-3 text-sm text-ink-2"><s.icon className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden />{s.text}</li>
          ))}
        </ol>
        <SetupHelpForm defaults={{ name: real?.name ?? "", email: real?.email ?? "", school: org?.name ?? "" }} />
      </div>
    </main>
  );
}
