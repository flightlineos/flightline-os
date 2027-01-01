import Link from "next/link";
import { FlaskConical } from "lucide-react";
import type { AppRole } from "@/lib/session-token";

const VIEWS: { role: "admin" | "cfi" | "student"; label: string }[] = [
  { role: "admin", label: "Owner" },
  { role: "cfi", label: "Instructor" },
  { role: "student", label: "Student" },
];

/** Shown on every page of a demo school: what this is, who you're viewing as, and the way out to a real trial. */
export default function DemoBanner({ role }: { role: AppRole }) {
  return (
    <div role="region" aria-label="Demo school" className="border-b border-amber-400/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100 print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2">
        <p className="flex min-w-0 items-center gap-2">
          <FlaskConical className="h-4 w-4 shrink-0 text-amber-300" aria-hidden />
          <span><strong className="font-semibold">Demo school.</strong> <span className="text-amber-100/80">Click anything. It&apos;s yours alone, nothing is emailed or charged, and it&apos;s deleted after a day.</span></span>
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <form action="/api/demo/switch" method="post" className="flex items-center gap-1 rounded-lg bg-black/20 p-0.5" aria-label="View the demo as">
            <span className="px-1.5 text-xs text-amber-100/70">View as</span>
            {VIEWS.map((v) => (
              <button key={v.role} name="role" value={v.role} type="submit" aria-pressed={role === v.role}
                className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold ${role === v.role ? "bg-amber-300 text-canvas" : "text-amber-100 hover:bg-white/10"}`}>
                {v.label}
              </button>
            ))}
          </form>
          <Link href="/trial/start" className="inline-flex min-h-[36px] items-center rounded-lg bg-emerald-500 px-3 text-xs font-bold text-canvas hover:bg-emerald-400">Start your free trial</Link>
        </div>
      </div>
    </div>
  );
}
