import type { Viewport } from "next";
import { cookies } from "next/headers";
import { readSession } from "@/lib/session";
import AppNav from "@/components/AppNav";
import DemoBanner from "@/components/demo/DemoBanner";
import { isDemoTenant } from "@/lib/demo/tenant";
import DemoGuide from "@/components/demo/DemoGuide";
import { loadGuide } from "@/lib/demo/guide-load";

export const dynamic = "force-dynamic";
export const viewport: Viewport = { themeColor: "#0B111A", colorScheme: "dark", width: "device-width", initialScale: 1 };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await readSession();
  const isOwner = session?.userId === "dev-owner";
  const sidebar = session?.appRole === "admin" && !isOwner;
  const startMini = sidebar && (await cookies()).get("fl_nav")?.value === "mini";
  const room = sidebar ? "md:pl-16 xl:group-has-[[data-nav=full]]/shell:pl-56 print:pl-0!" : session ? "md:pt-12 print:pt-0" : "";
  const guide = session && isDemoTenant(session.locationId) ? await loadGuide(session.locationId) : null;
  return (
    <div className="group/shell liquid-glass-canvas flex min-h-dvh flex-col text-ink">
      {session && <AppNav role={session.appRole} isOwner={isOwner} name={session.name ?? session.email} startMini={startMini} />}
      <div className={`min-w-0 flex-1 ${room}`}>{session && isDemoTenant(session.locationId) && <DemoBanner role={session.appRole} />}{children}</div>
      {session && guide && <DemoGuide role={session.appRole} initial={guide} />}
    </div>
  );
}
