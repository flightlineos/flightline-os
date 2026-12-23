"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, Copy, Link2, Loader2, RefreshCw } from "lucide-react";
import { linkMyBusyCalendar, refreshMyBusyCalendar, resetMyCalendarLink, unlinkMyBusyCalendar } from "@/lib/calendar/actions";
import type { MyCalendar } from "@/lib/calendar/load";

const btn = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold disabled:opacity-60";

function ago(iso: string): string {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} hr ago` : `${Math.round(h / 24)} days ago`;
}

/** Profile: subscribe to your flights in Google/Apple/Outlook, and (instructors) block time from another calendar. */
export default function CalendarCard({ cal }: { cal: MyCalendar }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const webcal = cal.feedUrl.replace(/^https?:\/\//, "webcal://");
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;

  async function copy() {
    try { await navigator.clipboard.writeText(cal.feedUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt("Copy your calendar link:", cal.feedUrl); }
  }
  function run(fn: () => Promise<{ ok: boolean; message?: string }>, okText: (r: never) => string) {
    setMsg(null);
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: okText(r as never) } : { ok: false, text: (r as { message: string }).message });
      router.refresh();
    });
  }

  return (
    <section id="calendar" aria-label="Calendar" className="scroll-mt-16 rounded-2xl border border-line bg-panel p-4">
      <h2 className="flex items-center gap-2 text-base font-bold text-ink"><CalendarDays className="h-4 w-4 text-emerald-400" aria-hidden /> Calendar</h2>
      <p className="mt-1 text-sm text-ink-2">Put your Flightline {cal.role === "cfi" ? "lessons" : "flights"} in the calendar you already use. Bookings, changes and cancellations show up there on their own.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={google} target="_blank" rel="noopener noreferrer" className={`${btn} bg-emerald-500 text-canvas hover:bg-emerald-400`}>Add to Google Calendar</a>
        <a href={webcal} className={`${btn} border border-line bg-panel-2 text-ink`}>Apple or Outlook</a>
        <button type="button" onClick={copy} className={`${btn} border border-line bg-panel-2 text-ink`}>{copied ? <Check className="h-4 w-4 text-emerald-400" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {copied ? "Copied" : "Copy link"}</button>
      </div>
      <p className="mt-2 text-xs text-ink-3">Apple Calendar checks for changes about every hour; Google and Outlook can take several hours. This link is private: anyone with it can see your {cal.role === "cfi" ? "lessons" : "flights"}.{" "}
        <button type="button" disabled={pending} onClick={() => { if (window.confirm("Turn off your current calendar link? Calendars using it stop updating, and you'll need to add the new one.")) run(() => resetMyCalendarLink(), () => "Old link turned off. Add the new one to your calendar."); }} className="font-semibold text-ink-2 underline underline-offset-2">Get a new link</button>
      </p>

      {cal.role === "cfi" && (
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><Link2 className="h-4 w-4 text-sky-300" aria-hidden /> Block time from your other calendar</h3>
          <p className="mt-1 text-sm text-ink-2">Teach somewhere else too, or fly with owners in their own airplanes? Link that calendar and students can&apos;t book you when you&apos;re busy. Flightline only keeps the busy times, never the event names or details.</p>
          {cal.busyLinked ? (
            <div className="mt-2 text-sm">
              <p className="text-ink">Linked{cal.busySyncedAt ? ` · checked ${ago(cal.busySyncedAt)}` : ""} · {cal.busyUpcoming} busy {cal.busyUpcoming === 1 ? "time" : "times"} in the next 2 weeks</p>
              {cal.busyError && <p role="alert" className="mt-1 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-200">Last check failed: {cal.busyError} Busy times from the last good check still apply.</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" disabled={pending} onClick={() => run(() => refreshMyBusyCalendar(), (r: { count: number }) => `Checked. ${r.count} busy ${r.count === 1 ? "time" : "times"} in the next 60 days.`)} className={`${btn} border border-line bg-panel-2 text-ink`}>{pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />} Check now</button>
                <button type="button" disabled={pending} onClick={() => run(() => unlinkMyBusyCalendar(), () => "Unlinked. Your outside busy times were removed.")} className={`${btn} border border-line bg-panel-2 text-ink-2`}>Unlink</button>
              </div>
            </div>
          ) : (
            <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); run(() => linkMyBusyCalendar({ url }), (r: { count: number }) => `Linked. Found ${r.count} busy ${r.count === 1 ? "time" : "times"} in the next 60 days.`); }}>
              <label htmlFor="busy-url" className="block text-xs font-medium text-ink-2">Your calendar&apos;s private iCal link</label>
              <input id="busy-url" type="url" inputMode="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" className="h-11 w-full rounded-lg border border-line bg-canvas px-3 text-base text-ink focus:border-emerald-400 focus:outline-none" />
              <button type="submit" disabled={pending} className={`${btn} bg-emerald-500 text-canvas hover:bg-emerald-400`}>{pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Link calendar</button>
              <details className="text-xs text-ink-3">
                <summary className="cursor-pointer font-semibold text-ink-2">Where do I find this link?</summary>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  <li><strong className="text-ink-2">Google Calendar</strong> (on a computer): Settings → click your calendar on the left → &ldquo;Secret address in iCal format&rdquo; → copy.</li>
                  <li><strong className="text-ink-2">Apple iCloud</strong>: in the Calendar app, share the calendar as a Public Calendar and copy the link.</li>
                  <li><strong className="text-ink-2">Outlook.com / Microsoft 365</strong>: Settings → Calendar → Shared calendars → Publish a calendar → copy the ICS link.</li>
                </ul>
              </details>
            </form>
          )}
        </div>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 rounded-lg p-2 text-sm ${msg.ok ? "bg-emerald-500/10 text-emerald-200" : "bg-red-500/10 text-red-300"}`}>{msg.text}</p>}
    </section>
  );
}
