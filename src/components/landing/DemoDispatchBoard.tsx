"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, MousePointerClick } from "lucide-react";
import DispatchGrid from "@/components/dispatch/DispatchGrid";
import { money } from "@/lib/billing/pricing";
import { buildDemoDispatchData } from "@/lib/demo/schedule";
import { nowLineTop } from "@/lib/dispatch/grid";
import { fmtDateLong, fmtTime, todayInTz, zonedToUtcMs } from "@/lib/dispatch/time";
import type { DispatchData, ReservationLite } from "@/lib/dispatch/types";
import { CURSOR_HIDDEN, FakeCursor, pointAt, useAutoplay, usePrefersReducedMotion, type CursorState } from "./autoplay";

const pill = "liquid-glass-pill inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl px-3 text-sm font-medium text-ink";
const RATE: Record<string, number> = { N172FL: 16500, N28PA: 17500, N152TW: 13500, N940DA: 19500 };
const CFI_RATE = 6000;
const NEW_ID = "demo-new-booking";
const INTRO = "Today's board: every airplane and instructor at a glance.";

const overlaps = (list: ReservationLite[], id: string | null, s: number, e: number) =>
  !!id && list.some((r) => (r.aircraftId === id || r.cfiId === id || r.studentId === id) && r.startMs < e && r.endMs > s);

/**
 * The landing page's dispatch board, playing itself: a flight is checked in and billed, a student
 * books an open slot, a later flight goes on weather hold, then it starts over. The real DispatchGrid
 * with sample data, always shown at 1:15 PM on the visitor's today. Hands-off; clicking opens the live demo.
 */
export default function DemoDispatchBoard() {
  const reduced = usePrefersReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [tz, setTz] = useState<string | null>(null);
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Chicago"), []);

  const scene = useMemo(() => {
    if (!tz) return null;
    const date = todayInTz(tz);
    const simNow = zonedToUtcMs(date, 13, 15, tz);
    return { simNow, data: buildDemoDispatchData(date, tz, simNow) };
  }, [tz]);

  const [data, setData] = useState<DispatchData | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [caption, setCaption] = useState(INTRO);
  const [cursor, setCursor] = useState<CursorState>(CURSOR_HIDDEN);
  useEffect(() => { if (scene) setData(scene.data); }, [scene]);

  useAutoplay(box, reduced || !scene || !data ? null : async (wait) => {
    const { simNow, data: base } = scene;
    let list = base.reservations;
    const update = (next: ReservationLite[]) => { list = next; setData({ ...base, reservations: next }); };
    const grid = () => box.current?.querySelector<HTMLElement>('[aria-label="Dispatch schedule"]') ?? null;
    const block = (id: string) => box.current?.querySelector<HTMLElement>(`[data-res-id="${id}"]`) ?? null;
    const click = async () => { setCursor((c) => ({ ...c, pressed: true })); await wait(220); setCursor((c) => ({ ...c, pressed: false })); };
    // Scroll only the board (never the page) to bring a flight into view, then glide the cursor to it.
    const goTo = async (id: string) => {
      const g = grid(), b = block(id);
      if (!g || !b || !box.current) return false;
      const gr = g.getBoundingClientRect(), br = b.getBoundingClientRect();
      const GUTTER = 56; // the sticky time column
      const fits = br.left >= gr.left + GUTTER && br.right <= gr.right;
      // Horizontal: only when the flight is off to the side, and then line its column up with the gutter.
      const left = fits ? g.scrollLeft : Math.max(0, g.scrollLeft + br.left - gr.left - GUTTER - 4);
      g.scrollTo({ top: Math.max(0, g.scrollTop + br.top - gr.top - 90), left, behavior: "smooth" });
      await wait(700);
      setCursor((c) => ({ ...c, ...pointAt(box.current!, block(id)!, 0.55, 0.35), shown: true }));
      await wait(850);
      return true;
    };

    // ---- reset
    update(base.reservations); setSelectedId(null); setHidden(new Set()); setCaption(INTRO);
    setCursor((c) => ({ ...c, shown: false }));
    await wait(60);
    const g = grid();
    if (g) g.scrollTo({ top: Math.max(0, (nowLineTop(simNow, base.gridStartMs, base.gridEndMs) ?? 0) - 96), left: 0 });
    if (box.current) { const b = box.current.getBoundingClientRect(); setCursor({ x: b.width * 0.7, y: b.height * 0.9, pressed: false, shown: false }); }
    await wait(1800);

    // ---- 1. check in the flight that's on now
    const ready = list
      .filter((r) => r.status === "booked" && r.aircraftId && !r.weatherHold && r.startMs <= simNow + 45 * 60e3 && r.endMs > simNow - 3600e3)
      .sort((a, b) => Math.abs(a.startMs - simNow) - Math.abs(b.startMs - simNow))[0];
    if (ready && (await goTo(ready.id))) {
      await click(); setSelectedId(ready.id);
      setCaption(`${ready.studentName} · ${ready.tail}${ready.cfiName ? ` with ${ready.cfiName}` : " solo"} · ${fmtTime(ready.startMs, base.timezone)}–${fmtTime(ready.endMs, base.timezone)}. Checking in: Hobbs 1.6`);
      await wait(1900);
      const total = Math.round(1.6 * (RATE[ready.tail ?? ""] ?? 16500)) + (ready.cfiName ? Math.round(1.6 * CFI_RATE) : 0);
      update(list.map((r) => (r.id === ready.id ? { ...r, status: "checked_in" } : r)));
      setCaption(`Checked in. ${money(total)} billed to ${ready.studentName}'s account and the receipt emailed. No typing.`);
      await wait(2800); setSelectedId(null);
    }

    // ---- 2. a student books an open afternoon slot
    const flyable = base.aircraft.filter((a) => a.status === "available");
    let booking: ReservationLite | null = null;
    for (const [hh, mm] of [[15, 0], [15, 30], [16, 0], [14, 30], [16, 30], [17, 0], [17, 30]]) {
      const s = zonedToUtcMs(base.date, hh, mm, base.timezone), e = s + 2 * 3600e3;
      const ac = flyable.find((a) => !overlaps(list, a.id, s, e));
      const cfi = base.cfis.find((c) => !overlaps(list, c.id, s, e));
      const stu = base.students.find((p) => !overlaps(list, p.id, s, e));
      if (ac && cfi && stu) {
        booking = { id: NEW_ID, flightType: "dual", status: "booked", aircraftId: ac.id, cfiId: cfi.id, studentId: stu.id, studentName: stu.name, cfiName: cfi.name, tail: ac.tail,
          departureAirportId: null, icao: null, startMs: s, endMs: e, estimatedTachHours: 1.7, soloSupervision: false, notes: "Booked from a phone", weatherHold: false };
        break;
      }
    }
    if (booking) {
      setHidden(new Set([NEW_ID]));
      update([...list, booking].sort((a, b) => a.startMs - b.startMs));
      setCaption(`${booking.studentName} opens FlightLine on their phone and picks an open slot…`);
      await wait(120);
      if (await goTo(NEW_ID)) {
        await click(); setHidden(new Set()); setSelectedId(NEW_ID);
        setCaption(`Booked: ${booking.studentName}, ${booking.tail} with ${booking.cfiName}, ${fmtTime(booking.startMs, base.timezone)}. Confirmation and calendar invite emailed.`);
        await wait(3000); setSelectedId(null);
      }
    }

    // ---- 3. weather hold on a later flight
    const upcoming = list.filter((r) => r.status === "booked" && r.aircraftId && !r.weatherHold && r.id !== NEW_ID && r.startMs > simNow);
    const later = upcoming.find((r) => r.startMs >= simNow + 3600e3) ?? upcoming[0] ?? list.find((r) => r.id === NEW_ID); // quiet days: hold the new booking
    if (later && (await goTo(later.id))) {
      await click();
      update(list.map((r) => (r.id === later.id ? { ...r, weatherHold: true } : r)));
      setCaption(`Gusts picked up: ${later.tail} at ${fmtTime(later.startMs, base.timezone)} is on weather hold. ${later.studentName} sees it before driving out.`);
      await wait(3000);
    }

    setCursor((c) => ({ ...c, shown: false }));
    setCaption("That's the whole day on one screen. Click to try it yourself.");
    await wait(2800);
  }, [reduced, scene, data === null]);

  if (!data || !scene) {
    return <div className="h-[436px] animate-pulse rounded-2xl border border-line bg-panel/60" aria-label="Loading sample schedule" />;
  }

  return (
    <Link href="/demo" aria-label="Watch a day on the dispatch board. Open the live demo to try it yourself."
      className="group block rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400">
      <div ref={box} className="relative space-y-3 overflow-hidden rounded-2xl">
        <div inert className="select-none space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={pill}><ChevronLeft className="h-4 w-4" /></span>
            <span className={`${pill} text-vfr`}>Today</span>
            <span className={pill}><ChevronRight className="h-4 w-4" /></span>
            <h3 className="ml-1 font-mono text-sm font-semibold tabular-nums text-ink">{fmtDateLong(data.date)}</h3>
            <span className="font-mono text-[11px] text-ink-3">{data.reservations.length} flights</span>
          </div>
          <DispatchGrid data={data} selectedId={selectedId} gridHeight="compact" nowOverrideMs={scene.simNow} hiddenIds={hidden} onSelect={() => undefined} onSlot={() => undefined} />
        </div>
        <div className="flex h-[64px] items-center justify-between gap-3 rounded-xl border border-line bg-panel/70 px-3 text-xs text-ink-2 sm:h-[48px]">
          <span className="flex min-w-0 items-center gap-1.5" aria-live="off">
            <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-vfr" aria-hidden />
            <span className="line-clamp-3 sm:line-clamp-2">{reduced ? "Sample schedule: every airplane and instructor at a glance." : caption}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-vfr group-hover:underline">Try it yourself <ArrowRight className="h-3.5 w-3.5" aria-hidden /></span>
        </div>
        <FakeCursor {...cursor} />
      </div>
    </Link>
  );
}
