import type { Viewport } from "next";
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
  const guide = session && isDemoTenant(session.locationId) ? await loadGuide(session.locationId) : null;
  return (
    <div className="liquid-glass-canvas flex min-h-dvh flex-col text-ink">
      {session && <AppNav role={session.appRole} isOwner={isOwner} name={session.name ?? session.email} />}
      <div className={session ? "flex-1 md:pt-12 print:pt-0" : "flex-1"}>{session && isDemoTenant(session.locationId) && <DemoBanner role={session.appRole} />}{children}</div>
      {session && guide && <DemoGuide role={session.appRole} initial={guide} />}
    </div>
  );
}
