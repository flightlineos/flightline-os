import type { Metadata } from "next";
import "./globals.css";
import RegisterServiceWorker from "@/components/push/RegisterServiceWorker";

export const metadata: Metadata = {
  title: "FlightLine OS",
  description: "Put your flight school on autopilot. Scheduling, billing, payments, maintenance and training records in one app for flight schools and flying clubs.",
  // Home-screen app on iPhone: full screen, its own name (icon: app/apple-icon.png).
  appleWebApp: { capable: true, title: "FlightLine", statusBarStyle: "black" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-canvas text-ink antialiased selection:bg-emerald-500/30 selection:text-ink">
        <RegisterServiceWorker />
        {children}
        <footer className="border-t border-line/60 px-4 py-4 text-center text-[11px] text-ink-3 print:hidden">
          © {new Date().getFullYear()} FlightLine OS. All rights reserved.
        </footer>
      </body>
    </html>
  );
}
