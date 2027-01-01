"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** On phones, the middle of a long story waits behind a button. Larger screens always show it. */
export default function StoryMore({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {!open && (
        <button type="button" onClick={() => setOpen(true)}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-line bg-panel px-4 text-base font-bold text-ink hover:border-emerald-500 sm:hidden">
          Read the full story <ChevronDown className="h-5 w-5" aria-hidden />
        </button>
      )}
      <div className={`space-y-4 ${open ? "" : "hidden sm:block"}`}>{children}</div>
    </>
  );
}
