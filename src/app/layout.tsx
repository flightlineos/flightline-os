import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FlightLine OS",
  description: "Aviation dispatch and flight-line management",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-canvas text-ink antialiased selection:bg-emerald-500/30 selection:text-ink">
        {children}
        <footer className="border-t border-line/60 px-4 py-4 text-center text-[11px] text-ink-3 print:hidden">
          © {new Date().getFullYear()} FlightLine OS. All rights reserved.
        </footer>
      </body>
    </html>
  );
}
