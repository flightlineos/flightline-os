"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, Send } from "lucide-react";
import { resetParentLink, saveGuardian, sendParentLink } from "@/lib/parents/actions";
import type { Guardian } from "@/lib/parents/load";

const field = "h-11 w-full rounded-lg border border-line bg-panel px-3 text-base text-ink";
const btn = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold disabled:opacity-60";

/** Parent/guardian contact, and their private read-only link. */
export default function GuardianSection({ studentId, studentName, guardian }: { studentId: string; studentName: string; guardian: Guardian | null }) {
  const router = useRouter();
  const g = guardian;
  const [editing, setEditing] = useState(!g?.email && !!g?.isMinor);
  const [isMinor, setIsMinor] = useState(!!g?.isMinor);
  const [name, setName] = useState(g?.name ?? "");
  const [email, setEmail] = useState(g?.email ?? "");
  const [phone, setPhone] = useState(g?.phone ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string; url?: string } | null>(null);
  const [pending, start] = useTransition();
  const first = studentName.split(/\s+/)[0];

  function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    start(async () => {
      const r = await saveGuardian({ studentId, isMinor, name: name || undefined, email: email || undefined, phone: phone || undefined });
      if (!r.ok) return setMsg({ ok: false, text: r.fieldErrors ? Object.values(r.fieldErrors).flat()[0] ?? r.message : r.message });
      setEditing(false);
      setMsg({ ok: true, text: email ? "Saved. Send the parent their link when you're ready." : "Saved." });
      router.refresh();
    });
  }
  function send() {
    setMsg(null);
    start(async () => {
      const r = await sendParentLink({ studentId });
      if (!r.ok) return setMsg({ ok: false, text: r.message });
      setMsg(r.emailed ? { ok: true, text: `Link sent to ${g?.email}.` } : { ok: true, text: "Demo school: no email is sent. Open the parent view to see it.", url: r.url });
      router.refresh();
    });
  }
  function reset() {
    if (!window.confirm(`Turn off every parent link sent for ${first} so far? Send a new one afterwards.`)) return;
    setMsg(null);
    start(async () => {
      const r = await resetParentLink({ studentId });
      setMsg(r.ok ? { ok: true, text: "Old links turned off. Send a new one." } : { ok: false, text: r.message });
      router.refresh();
    });
  }

  return (
    <div className="mt-2 rounded-xl border border-line bg-panel-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-ink">Parent / guardian</h3>
        {!editing && <button type="button" onClick={() => setEditing(true)} className="min-h-[36px] text-sm font-semibold text-ink-2 underline-offset-2 hover:underline">{g?.email ? "Edit" : "Add"}</button>}
      </div>
      {!editing && (g?.email ? (
        <div className="mt-1 text-sm">
          <p className="text-ink">{g.name}{g.isMinor && <span className="ml-2 rounded bg-amber-400/15 px-1.5 py-0.5 text-xs font-semibold text-amber-200">Under 18</span>}</p>
          <p className="text-ink-3">{g.email}{g.phone ? ` · ${g.phone}` : ""}</p>
          <p className="mt-1 text-xs text-ink-3">Gets copies of bookings, receipts and lesson notes{g.linkSentAt ? ` · link sent ${new Date(g.linkSentAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : " · link not sent yet"}.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={send} className={`${btn} bg-emerald-500 text-canvas`}>{pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} {g.linkSentAt ? "Send link again" : "Send parent link"}</button>
            {g.linkSentAt && <button type="button" disabled={pending} onClick={reset} className={`${btn} border border-line bg-panel text-ink-2`}>Turn off old links</button>}
          </div>
        </div>
      ) : (
        <p className="mt-1 text-xs text-ink-3">{g?.isMinor ? `${first} is under 18. Add a parent or guardian.` : "Optional. Parents get a private page with lessons, progress and the account (and can pay it), plus email copies."}</p>
      ))}
      {editing && (
        <form onSubmit={save} className="mt-2 space-y-2" aria-label={`Parent or guardian for ${studentName}`}>
          <label className="flex min-h-[40px] items-center gap-2 text-sm text-ink"><input type="checkbox" className="h-5 w-5 accent-emerald-500" checked={isMinor} onChange={(e) => setIsMinor(e.target.checked)} /> {first} is under 18</label>
          <div className="grid gap-2 sm:grid-cols-3">
            <div><label htmlFor={`gn-${studentId}`} className="mb-1 block text-xs font-medium text-ink-2">Name</label><input id={`gn-${studentId}`} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} className={field} /></div>
            <div><label htmlFor={`ge-${studentId}`} className="mb-1 block text-xs font-medium text-ink-2">Email</label><input id={`ge-${studentId}`} type="email" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} className={field} /></div>
            <div><label htmlFor={`gp-${studentId}`} className="mb-1 block text-xs font-medium text-ink-2">Phone <span className="font-normal text-ink-3">(optional)</span></label><input id={`gp-${studentId}`} type="tel" value={phone} maxLength={30} onChange={(e) => setPhone(e.target.value)} className={field} /></div>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className={`${btn} flex-1 bg-emerald-500 text-canvas`}>{pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Save</button>
            <button type="button" onClick={() => setEditing(false)} className={`${btn} border border-line bg-panel text-ink`}>Cancel</button>
          </div>
        </form>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`mt-2 rounded-lg p-2 text-sm ${msg.ok ? "bg-emerald-500/10 text-emerald-200" : "bg-red-500/10 text-red-300"}`}>
          {msg.text} {msg.url && <a href={msg.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold underline">Open parent view <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>}
        </p>
      )}
    </div>
  );
}
