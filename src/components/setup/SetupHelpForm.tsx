"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Paperclip, ShieldAlert, X } from "lucide-react";
import { HELP_EXTENSIONS, helpFileProblem } from "@/lib/setup/help-request";

const input = "min-h-[48px] w-full rounded-lg border border-line bg-panel px-3 text-base text-ink focus:border-emerald-500 focus:outline-none";
const label = "block text-xs font-semibold text-ink-2";

export default function SetupHelpForm({ defaults }: { defaults: { name: string; email: string; school: string } }) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function addFiles(list: FileList | null) {
    const next = [...files, ...Array.from(list ?? [])].filter((f, i, all) => all.findIndex((g) => g.name === f.name && g.size === f.size) === i);
    setFiles(next);
    setError(next.length ? helpFileProblem(next) : null);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const problem = helpFileProblem(files);
    if (problem) { setError(problem); return; }
    const fd = new FormData(e.currentTarget);
    fd.delete("files");
    for (const f of files) fd.append("files", f);
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/setup-help", { method: "POST", body: fd });
      const out = (await res.json().catch(() => null)) as { ok: boolean; message?: string } | null;
      if (out?.ok) setDone(true);
      else setError(out?.message ?? (res.status === 413 ? "Those files are too big to send here. Email them to support@flightlineos.com." : "Something went wrong. Please try again."));
    } catch {
      setError("Couldn't reach FlightLine. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="rounded-2xl border border-emerald-500/40 bg-panel p-6 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" aria-hidden />
        <h2 className="mt-3 text-xl font-bold">Got it. We&apos;re on it.</h2>
        <p className="mt-2 text-sm text-ink-2">We&apos;ll email you when your students and airplanes are in, or if we have a question about your files.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-line bg-panel p-5 text-left">
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="sh-name" className={label}>Your name</label><input id="sh-name" name="name" required minLength={2} maxLength={100} defaultValue={defaults.name} autoComplete="name" className={input} /></div>
        <div><label htmlFor="sh-email" className={label}>Email</label><input id="sh-email" name="email" type="email" required defaultValue={defaults.email} autoComplete="email" className={input} /></div>
        <div><label htmlFor="sh-school" className={label}>Flight school</label><input id="sh-school" name="school" required minLength={2} maxLength={120} defaultValue={defaults.school} autoComplete="organization" className={input} /></div>
        <div><label htmlFor="sh-phone" className={label}>Phone <span className="font-normal text-ink-3">(optional)</span></label><input id="sh-phone" name="phone" type="tel" maxLength={30} autoComplete="tel" className={input} /></div>
      </div>
      {/* Honeypot: people never see or fill this. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      <div>
        <span className={label}>Your files</span>
        <label className="mt-1 flex min-h-[96px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line bg-canvas p-4 text-center hover:border-emerald-500">
          <Paperclip className="h-5 w-5 text-emerald-400" aria-hidden />
          <span className="text-sm font-semibold text-ink">Choose files</span>
          <span className="text-xs text-ink-3">Student list, fleet list, or an export from your current software. Spreadsheets, PDFs or photos, up to 5 files and 4 MB.</span>
          <input type="file" multiple accept={HELP_EXTENSIONS.map((e) => `.${e}`).join(",")} className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        </label>
        {files.length > 0 && (
          <ul className="mt-2 space-y-1">
            {files.map((f) => (
              <li key={f.name + f.size} className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2 text-sm">
                <span className="truncate">{f.name} <span className="text-ink-3">· {Math.ceil(f.size / 1024)} KB</span></span>
                <button type="button" onClick={() => { const next = files.filter((g) => g !== f); setFiles(next); setError(next.length ? helpFileProblem(next) : null); }} aria-label={`Remove ${f.name}`} className="inline-flex h-8 w-8 items-center justify-center rounded text-ink-3 hover:text-ink"><X className="h-4 w-4" aria-hidden /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <label htmlFor="sh-note" className={label}>Anything we should know? <span className="font-normal text-ink-3">(optional)</span></label>
        <textarea id="sh-note" name="note" rows={3} maxLength={2000} placeholder="e.g. Our rates are on the second tab. Sarah and Mike are instructors." className="w-full rounded-lg border border-line bg-panel p-3 text-base text-ink focus:border-emerald-500 focus:outline-none" />
      </div>
      {error && <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-950/60 p-3 text-sm text-red-200"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {error}</p>}
      <button type="submit" disabled={busy} className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 text-base font-bold text-canvas hover:bg-emerald-400 disabled:opacity-70">
        {busy ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Sending…</> : "Send my files"}
      </button>
      <p className="text-center text-xs text-ink-3">Your files go only to the FlightLine team, to set up your account. See our <a href="/privacy" className="underline hover:text-ink">Privacy Policy</a>.</p>
    </form>
  );
}
