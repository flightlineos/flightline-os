"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Mail } from "lucide-react";
import { updateReplyToEmail } from "@/lib/school/actions";

/** Admin setting: the inbox that students' replies to booking emails, reminders and receipts go to. */
export default function ReplyToCard({ email }: { email: string }) {
  const [value, setValue] = useState(email);
  const [saved, setSaved] = useState(email);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const dirty = value.trim().toLowerCase() !== saved;

  return (
    <section id="reply-to" aria-label="Student replies" className="scroll-mt-16 rounded-xl border border-line bg-panel p-4">
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Mail className="h-4 w-4 text-emerald-400" aria-hidden /> Student replies go to</h2>
      <p className="mt-0.5 text-xs text-ink-3">Flightline sends booking emails, reminders and receipts for you. When a student hits Reply, it comes to this inbox.</p>
      <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        start(async () => {
          const r = await updateReplyToEmail({ email: value });
          if (r.ok) { setSaved(value.trim().toLowerCase()); setMsg({ ok: true, text: "Saved" }); }
          else setMsg({ ok: false, text: r.message });
        });
      }}>
        <label htmlFor="reply-to-email" className="sr-only">Email for student replies</label>
        <input id="reply-to-email" type="email" required value={value} onChange={(e) => { setValue(e.target.value); setMsg(null); }} placeholder="frontdesk@yourschool.com"
          className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 text-sm text-ink focus:border-emerald-500 focus:outline-none sm:max-w-sm" />
        <button type="submit" disabled={!dirty || pending} className="h-11 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-canvas hover:bg-emerald-400 disabled:opacity-40">{pending ? "Saving…" : "Save"}</button>
        {msg && <span role="status" className={`flex items-center gap-1 text-xs ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.ok && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}{msg.text}</span>}
      </form>
    </section>
  );
}
