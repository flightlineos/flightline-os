import type { Metadata } from "next";
import "./globals.css";
import RegisterServiceWorker from "@/components/push/RegisterServiceWorker";

const SITE_TITLE = "Flight School Scheduling & Billing Software | FlightLine";
const SITE_DESCRIPTION = "Scheduling, automatic billing, online payments, maintenance tracking and training records for Part 61 flight schools and flying clubs. Try the live demo free — no sales call. $249/mo flat.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "https://flightlineos.com"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: "FlightLine",
  // Link previews (Facebook groups, texts, Slack…). The image is app/opengraph-image.tsx.
  openGraph: { type: "website", siteName: "FlightLine", title: SITE_TITLE, description: SITE_DESCRIPTION, url: "/", locale: "en_US" },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION },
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
