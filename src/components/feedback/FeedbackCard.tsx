"use client";

import { useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { Bug, CheckCircle2, Heart, Lightbulb, Loader2, MessageSquarePlus, Send } from "lucide-react";
import { submitFeedback } from "@/lib/feedback/actions";

type Category = "idea" | "problem" | "praise";
const CATEGORIES: { value: Category; label: string; icon: typeof Lightbulb; prompt: string }[] = [
  { value: "idea", label: "Idea", icon: Lightbulb, prompt: "What would make your day on the ramp easier?" },
  { value: "problem", label: "Problem", icon: Bug, prompt: "What went wrong, and what were you trying to do?" },
  { value: "praise", label: "Something I like", icon: Heart, prompt: "What's working well for your school?" },
];

/** Invites school staff to tell us what to improve. Rendered only on staff pages (never for students). */
export default function FeedbackCard() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<Category>("idea");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const current = CATEGORIES.find((c) => c.value === category)!;

  function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await submitFeedback({ category, message, page: path ?? undefined });
      if (!res.ok) { setError(res.message); return; }
      setSent(true);
      setMessage("");
    });
  }

  return (
    <section aria-label="Feedback" className="liquid-glass rounded-2xl p-4 sm:p-5">
      {sent ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink"><CheckCircle2 className="h-5 w-5 text-emerald-400" aria-hidden /> Thank you! Your feedback goes straight to the people building FlightLine.</p>
          <button type="button" onClick={() => { setSent(false); setOpen(true); }} className="text-sm font-semibold text-emerald-400 hover:underline">Send more</button>
        </div>
      ) : !open ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-ink"><MessageSquarePlus className="h-5 w-5 text-emerald-400" aria-hidden /> Help us build a better FlightLine</h2>
            <p className="mt-0.5 text-sm text-ink-2">Got an idea, hit a snag, or love something? Every note is read, and it shapes what we build next.</p>
          </div>
          <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-bold text-canvas hover:bg-emerald-400">
            <MessageSquarePlus className="h-4 w-4" aria-hidden /> Share feedback
          </button>
        </div>
      ) : (
        <form onSubmit={send} className="space-y-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-ink"><MessageSquarePlus className="h-5 w-5 text-emerald-400" aria-hidden /> Share feedback</h2>
          <div role="radiogroup" aria-label="Type of feedback" className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => {
              const Icon = c.icon;
              const on = c.value === category;
              return (
                <button key={c.value} type="button" role="radio" aria-checked={on} onClick={() => setCategory(c.value)}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition ${on ? "border-emerald-500 bg-emerald-500/15 text-ink" : "border-line bg-panel text-ink-2 hover:text-ink"}`}>
                  <Icon className="h-4 w-4" aria-hidden /> {c.label}
                </button>
              );
            })}
          </div>
          <label htmlFor="feedback-message" className="sr-only">Your feedback</label>
          <textarea id="feedback-message" value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={4000} required autoFocus
            placeholder={current.prompt}
            className="w-full rounded-xl border border-line bg-panel-2 p-3 text-sm text-ink placeholder:text-ink-3 focus:border-emerald-500 focus:outline-none" />
          {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={pending || message.trim().length < 3} className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-bold text-canvas hover:bg-emerald-400 disabled:opacity-50">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Send feedback
            </button>
            <button type="button" onClick={() => setOpen(false)} className="inline-flex min-h-[48px] items-center rounded-xl border border-line bg-panel px-4 text-sm font-semibold text-ink-2 hover:text-ink">Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}
