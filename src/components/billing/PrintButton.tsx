"use client";

import { Printer } from "lucide-react";

export default function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-line bg-panel-2 px-3 text-sm font-semibold text-ink print:hidden">
      <Printer className="h-4 w-4" aria-hidden /> Print
    </button>
  );
}
