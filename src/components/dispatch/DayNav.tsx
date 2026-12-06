import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, fmtDateLong, todayInTz } from "@/lib/dispatch/time";
const btn = "liquid-glass-pill inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-2xl px-3.5 text-sm font-medium text-ink transition hover:brightness-110 active:scale-[0.99]";
export default function DayNav({ date, timezone }: { date: string; timezone: string }) {
  const today = todayInTz(timezone);
  return (
    <nav aria-label="Choose day" className="flex flex-wrap items-center gap-2.5">
      <Link href={`/dispatch?date=${addDays(date, -1)}`} className={btn} aria-label="Previous day"><ChevronLeft className="h-5 w-5" aria-hidden /></Link>
      <Link href="/dispatch" className={btn} aria-current={date === today ? "date" : undefined}>Today</Link>
      <Link href={`/dispatch?date=${addDays(date, 1)}`} className={btn} aria-label="Next day"><ChevronRight className="h-5 w-5" aria-hidden /></Link>
      <h1 className="ml-1 font-mono text-base font-semibold tabular-nums text-ink">{fmtDateLong(date)}</h1>
      <form action="/dispatch" method="get" className="ml-auto flex items-center gap-2">
        <label className="sr-only" htmlFor="dispatch-date">Go to date</label>
        <input id="dispatch-date" type="date" name="date" defaultValue={date} className="liquid-glass-pill h-12 rounded-2xl px-3.5 font-mono text-sm tabular-nums text-ink" />
        <button type="submit" className={btn}>Go</button>
      </form>
    </nav>
  );
}
