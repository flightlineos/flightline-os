import type { Viewport } from "next";
import { readSession } from "@/lib/session";
import AppNav from "@/components/AppNav";

export const dynamic = "force-dynamic";
export const viewport: Viewport = { themeColor: "#0B111A", colorScheme: "dark", width: "device-width", initialScale: 1 };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await readSession();
  const isOwner = session?.userId === "dev-owner";
  return (
    <div className="liquid-glass-canvas flex min-h-dvh flex-col text-ink">
      {session && <AppNav role={session.appRole} isOwner={isOwner} name={session.name ?? session.email} />}
      <div className={session ? "flex-1 pt-12 print:pt-0" : "flex-1"}>{children}</div>
    </div>
  );
}
