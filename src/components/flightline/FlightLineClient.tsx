"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ClipboardCheck, Plane, X } from "lucide-react";
import CheckInForm from "@/components/checkin/CheckInForm";
import { fmtTime } from "@/lib/dispatch/time";
import type { FlightLineData, FlightLineItem } from "@/lib/flightline/load";

const TYPE: Record<FlightLineItem["flightType"], string> = { dual: "Dual", solo: "Solo", ground: "Ground", sim: "Sim" };

export default function FlightLineClient({ data }: { data: FlightLineData }) {
  const router = useRouter();
  const [open, setOpen] = useState<FlightLineItem | null>(null);

  // Keep the list fresh while the phone sits on the ramp (paused while a check-in is open).
  useEffect(() => {
    if (open) return;
    const id = setInterval(() => router.refresh(), 60_000);
    const onVis = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [open, router]);

  const booked = data.items.filter((i) => i.status === "booked");
  const done = data.items.filter((i) => i.status === "checked_in");
  const now = Date.now();
  const due = booked.filter((i) => i.startMs <= now + 3_600_000);
  const later = booked.filter((i) => i.startMs > now + 3_600_000);

  const Card = ({ i }: { i: FlightLineItem }) => (
    <li className="rounded-xl border border-line bg-panel p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-lg font-bold text-ink"><Plane className="h-5 w-5" aria-hidden /> <span className="font-mono">{i.tail ?? `${TYPE[i.flightType]} session`}</span></p>
          <p className="text-sm text-ink-2">{i.studentName}{i.cfiName ? ` · ${i.cfiName}` : ""}</p>
          <p className="text-sm text-ink-3">{TYPE[i.flightType]} · <span className="font-mono tabular-nums">{fmtTime(i.startMs, data.timezone)} – {fmtTime(i.endMs, data.timezone)}</span></p>
        </div>
      </div>
      <button type="button" onClick={() => setOpen(i)} className="mt-3 inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 text-base font-bold text-white">
        <ClipboardCheck className="h-5 w-5" aria-hidden /> Check in
      </button>
    </li>
  );

  return (
    <main className="mx-auto max-w-xl space-y-4 p-3">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-ink">Flight line</h1>
        <Link href="/squawks" className="inline-flex min-h-[48px] items-center rounded-lg border border-line bg-panel px-4 text-sm font-semibold">Report squawk</Link>
      </div>

      {booked.length === 0 && <p className="rounded-lg bg-panel-2 p-4 text-ink-2">Nothing waiting to be checked in today.</p>}
      {due.length > 0 && (<section aria-label="Ready to check in"><h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Flying now / within the hour</h2><ul className="space-y-3">{due.map((i) => <Card key={i.reservationId} i={i} />)}</ul></section>)}
      {later.length > 0 && (<section aria-label="Later today"><h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Later today</h2><ul className="space-y-3">{later.map((i) => <Card key={i.reservationId} i={i} />)}</ul></section>)}
      {done.length > 0 && <p className="text-sm text-ink-3">{done.length} checked in today.</p>}

      {open && (
        <div role="dialog" aria-modal="true" aria-label="Check in" className="fixed inset-0 z-50 overflow-y-auto bg-canvas p-3">
          <div className="mx-auto max-w-xl">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-lg font-bold">Check in</h2>
              <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="inline-flex h-12 w-12 items-center justify-center rounded-lg hover:bg-white/5"><X className="h-5 w-5" aria-hidden /></button>
            </div>
            <CheckInForm target={open} timezone={data.timezone} mode="staff" onCancel={() => setOpen(null)} onFinished={() => { setOpen(null); router.refresh(); }} />
          </div>
        </div>
      )}
    </main>
  );
}

