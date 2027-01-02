"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, GraduationCap, LayoutDashboard, MousePointerClick, Plane, TriangleAlert, Users, Wallet } from "lucide-react";
import DashboardBoard from "@/components/dashboard/DashboardBoard";
import { money } from "@/lib/billing/pricing";
import type { DashboardData } from "@/lib/dashboard/load";
import { afterCheckIn, afterPayment, buildDemoDashboard, DEMO_FLIGHT, DEMO_PAYER } from "@/lib/demo/dashboard";
import { todayInTz, zonedToUtcMs } from "@/lib/dispatch/time";
import { CURSOR_HIDDEN, FakeCursor, pointAt, useAutoplay, usePrefersReducedMotion, type CursorState } from "./autoplay";

const INTRO = "The first page an owner sees: money, hours, and what needs attention today.";
const RAIL = [LayoutDashboard, CalendarDays, Plane, Users, GraduationCap, Wallet, TriangleAlert];
const H = "h-[540px] sm:h-[580px]";

/** Numbers on their way from one dashboard to the next, so the tiles count up instead of jumping. */
function between(a: DashboardData, b: DashboardData, t: number): DashboardData {
  const mix = (x: number, y: number) => x + (y - x) * t;
  return { ...b, billed: { ...b.billed, now: mix(a.billed.now, b.billed.now) }, collected: { ...b.collected, now: mix(a.collected.now, b.collected.now) }, hours: { ...b.hours, now: mix(a.hours.now, b.hours.now) }, owedCents: mix(a.owedCents, b.owedCents) };
}

/**
 * The homepage's owner dashboard, playing itself: a waiting flight is checked in and the totals move, a
 * week's money is read off the chart, a student pays, and a student who stopped flying turns up. The real
 * DashboardBoard with sample data, always at 1:15 PM on the visitor's today. Clicking opens the live demo.
 */
export default function DemoDashboard() {
  const reduced = usePrefersReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const [tz, setTz] = useState<string | null>(null);
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Chicago"), []);
  const scene = useMemo(() => {
    if (!tz) return null;
    const today = todayInTz(tz);
    return { nowMs: zonedToUtcMs(today, 13, 15, tz), start: buildDemoDashboard(today, tz) };
  }, [tz]);
  const [data, setData] = useState<DashboardData | null>(null);
  const [week, setWeek] = useState<number | null>(null);
  const [caption, setCaption] = useState(INTRO);
  const [cursor, setCursor] = useState<CursorState>(CURSOR_HIDDEN);

  useAutoplay(box, reduced || !scene ? null : async (wait) => {
    const find = (sel: string, text?: string) => [...(pane.current?.querySelectorAll<HTMLElement>(sel) ?? [])].find((e) => !text || e.textContent?.includes(text)) ?? null;
    const click = async () => { setCursor((c) => ({ ...c, pressed: true })); await wait(220); setCursor((c) => ({ ...c, pressed: false })); };
    // Scrolls only the dashboard, never the page.
    const scrollTo = async (el: HTMLElement | null) => {
      const p = pane.current;
      if (!p) return;
      const top = el ? p.scrollTop + el.getBoundingClientRect().top - p.getBoundingClientRect().top - 16 : 0;
      if (Math.abs(top - p.scrollTop) < 4) return;
      p.scrollTo({ top, behavior: "smooth" });
      await wait(900);
    };
    const goTo = async (el: HTMLElement | null, fx = 0.5, fy = 0.5) => {
      if (!el || !box.current) return;
      setCursor((c) => ({ ...c, ...pointAt(box.current!, el, fx, fy), shown: true }));
      await wait(850);
    };
    const change = async (from: DashboardData, to: DashboardData) => { for (let i = 1; i <= 14; i++) { setData(between(from, to, i / 14)); await wait(50); } setData(to); };

    // ---- reset
    const start = scene.start;
    setData(start); setWeek(null); setCaption(INTRO); setCursor((c) => ({ ...c, shown: false }));
    await wait(60);
    pane.current?.scrollTo({ top: 0 });
    if (box.current) { const b = box.current.getBoundingClientRect(); setCursor({ x: b.width * 0.7, y: b.height * 0.8, pressed: false, shown: false }); }
    await wait(2400);

    // ---- 1. check in the flight that's waiting
    const first = DEMO_FLIGHT.student.split(" ")[0];
    setCaption(`${first}'s flight landed but was never checked in. Flightline caught it.`);
    const row = find('[aria-label="Needs attention"] li', "waiting for check-in");
    if (pane.current && row && row.getBoundingClientRect().bottom > pane.current.getBoundingClientRect().bottom) await scrollTo(find('[aria-label="Needs attention"]'));
    await goTo(row, 0.85);
    await wait(900);
    await click();
    await scrollTo(null);
    setCaption(`Checked in. ${money(DEMO_FLIGHT.aircraftCents + DEMO_FLIGHT.cfiCents)} billed, and hours and balances update on their own.`);
    const flown = afterCheckIn(start);
    await change(start, flown);
    await goTo(find('[aria-label="Last 30 days"] > *'), 0.55, 0.55);
    await wait(2400);

    // ---- 2. a week's money
    await scrollTo(find('[aria-label="Billed and collected by week"]'));
    setCaption("What you billed and what you collected, week by week.");
    for (const i of [5, 6, 7]) { const moving = goTo(find(`[data-week="${i}"]`), 0.5, 0.6); await wait(600); setWeek(i); await moving; await wait(i === 7 ? 1500 : 500); }
    setWeek(null);

    // ---- 3. a student pays
    await scrollTo(find('[aria-label="Outstanding balances"]'));
    setCaption("Who has a balance, biggest first.");
    await goTo(find('[aria-label="Outstanding balances"] li', DEMO_PAYER), 0.8);
    await wait(1300);
    const paid = afterPayment(flown);
    setData(paid);
    setCaption(`${DEMO_PAYER.split(" ")[0]} just paid by card from a phone. The balance clears itself.`);
    await wait(2800);

    // ---- 4. a student who stopped flying
    await scrollTo(find('[aria-label="Students to call"]'));
    await goTo(find('[aria-label="Students to call"] li'), 0.45);
    setCaption("Noah hasn't flown in 23 days and has nothing booked. Time for a phone call.");
    await wait(3200);

    setCursor((c) => ({ ...c, shown: false }));
    setCaption("That's your whole school on one page. Click to try it yourself.");
    await scrollTo(null);
    await wait(2200);
  }, [reduced, scene]);

  const shown = data ?? scene?.start;
  return (
    <div ref={box} className="group relative overflow-hidden rounded-2xl">
      <div inert aria-hidden className={`flex select-none overflow-hidden rounded-2xl border border-line bg-canvas ${H}`}>
        <div className="hidden w-[52px] shrink-0 flex-col items-center gap-2 border-r border-line pt-4 sm:flex">
          <span className="mb-2 h-2.5 w-2.5 rounded-sm bg-emerald-500" />
          {RAIL.map((Icon, i) => <span key={i} className={`flex h-9 w-9 items-center justify-center rounded-lg ${i ? "text-ink-3" : "bg-white/10 text-emerald-400"}`}><Icon className="h-5 w-5" /></span>)}
        </div>
        <div ref={pane} className="liquid-glass-canvas min-w-0 flex-1 overflow-hidden p-3">
          {shown && scene ? <DashboardBoard data={shown} firstName="Jordan" hour={13} nowMs={scene.nowMs} preview chartWeek={week} /> : <div className="h-full animate-pulse rounded-xl bg-panel/60" />}
        </div>
      </div>
      <div className="mt-3 flex h-[64px] items-center justify-between gap-3 rounded-xl border border-line bg-panel/70 px-3 text-xs text-ink-2 sm:h-[48px]">
        <span className="flex min-w-0 items-center gap-1.5" aria-live="off">
          <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-vfr" aria-hidden />
          <span className="line-clamp-3 sm:line-clamp-2">{reduced ? "Sample dashboard: money, hours, and what needs attention today." : caption}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-vfr group-hover:underline">Try it yourself <ArrowRight className="h-3.5 w-3.5" aria-hidden /></span>
      </div>
      <FakeCursor {...cursor} />
      <Link href="/demo" aria-label="Watch the owner dashboard update after a check-in. Open the live demo to try it yourself."
        className="absolute inset-0 z-[60] rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-400" />
    </div>
  );
}
