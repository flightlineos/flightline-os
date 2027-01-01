"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Loader2, MessageCircleQuestion, Plane, X } from "lucide-react";
import { MAX_QUESTION, isHelperLink, type HelperIssue, type HelperMessage } from "@/lib/setup/helper/knowledge";

const STARTERS = ["How do I import from Excel?", "Should I bill on Hobbs or tach?", "What happens when I add a student?"];
const WIDE = "(min-width: 1280px)";

/** **bold** and [links](/to-our-pages) only. Everything else is plain text, so an answer can't inject anything. */
function Answer({ text }: { text: string }) {
  return (
    <div className="space-y-2 whitespace-pre-wrap break-words text-ink">
      {text.split(/\n{2,}/).map((p, i) => (
        <p key={i}>
          {p.split(/(\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\))/).map((part, j) => {
            const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
            if (link) return isHelperLink(link[2]) ? <Link key={j} href={link[2]} className="font-semibold text-emerald-400 hover:underline">{link[1]}</Link> : link[1];
            return /^\*\*.+\*\*$/.test(part) ? <strong key={j}>{part.slice(2, -2)}</strong> : part;
          })}
        </p>
      ))}
    </div>
  );
}

/** Setup questions answered by AI, beside the checklist. The opening check comes from the school's own data, not AI. */
export default function SetupHelper({ issues, schoolKey }: { issues: HelperIssue[]; schoolKey: string }) {
  const closedKey = `flightline:setup-helper-closed:${schoolKey}`;
  const chatKey = `flightline:setup-helper-chat:${schoolKey}`;
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<HelperMessage[]>([]);
  const [partial, setPartial] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const abort = useRef<AbortController | null>(null);

  // Open on a computer unless they closed it; on a phone it waits for a tap. The chat survives a trip to another page.
  useEffect(() => {
    try {
      setOpen(window.matchMedia(WIDE).matches && window.localStorage.getItem(closedKey) !== "1");
      const saved = JSON.parse(window.sessionStorage.getItem(chatKey) ?? "[]");
      if (Array.isArray(saved)) setMessages(saved);
    } catch {}
    return () => abort.current?.abort();
  }, [closedKey, chatKey]);
  useEffect(() => { const el = scroller.current; if (el && (messages.length || partial || error)) el.scrollTop = el.scrollHeight; }, [messages, partial, error, open]);

  const show = () => { setOpen(true); window.localStorage.removeItem(closedKey); requestAnimationFrame(() => field.current?.focus()); };
  const hide = () => { setOpen(false); window.localStorage.setItem(closedKey, "1"); requestAnimationFrame(() => opener.current?.focus()); };

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const next: HelperMessage[] = [...messages, { role: "user", content: q }];
    setMessages(next); setInput(""); setError(null); setPartial(""); setBusy(true);
    const ctl = (abort.current = new AbortController());
    let text = "", problem: string | null = null, done = false;
    try {
      const res = await fetch("/api/setup-helper", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: next }), signal: ctl.signal });
      if (!res.ok || !res.body) problem = (await res.json().catch(() => null))?.message ?? "Something went wrong. Please try again.";
      else {
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        for (let buf = ""; ; ) {
          const r = await reader.read();
          if (r.done) break;
          buf += r.value;
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            const o = JSON.parse(line) as { text?: string; error?: string; done?: boolean };
            if (o.text) { text += o.text; setPartial(text); }
            if (o.error) problem = o.error;
            if (o.done) done = true;
          }
        }
      }
    } catch { if (ctl.signal.aborted) return; }
    if (!done && !problem) problem = "The connection dropped. Please try again.";
    setBusy(false); setPartial("");
    if (problem) { setMessages(messages); setInput(q); setError(problem); return; }
    const all: HelperMessage[] = [...next, { role: "assistant", content: text.trim().slice(0, 6000) }];
    setMessages(all);
    try { window.sessionStorage.setItem(chatKey, JSON.stringify(all.slice(-40))); } catch {}
  }

  if (!open) return (
    <button ref={opener} type="button" onClick={show} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/40 bg-panel px-4 text-sm font-semibold text-ink hover:border-emerald-400">
      <MessageCircleQuestion className="h-5 w-5 text-emerald-400" aria-hidden /> Questions about setup? Ask the helper
    </button>
  );
  return (
    <aside data-setup-helper="open" aria-label="Setup helper" onKeyDown={(e) => { if (e.key === "Escape") hide(); }}
      className="fixed inset-0 z-50 m-0 flex flex-col border-line bg-panel sm:left-auto sm:w-[27rem] sm:border-l md:top-12 md:z-30 print:hidden">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400"><Plane className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0 flex-1"><h2 className="font-bold leading-tight text-ink">Setup helper</h2><p className="text-xs text-ink-2">AI assistant. It can&apos;t change your account.</p></div>
        <button type="button" onClick={hide} aria-label="Close setup helper" className="flex h-11 w-11 items-center justify-center rounded-lg text-ink-2 hover:text-ink"><X className="h-5 w-5" aria-hidden /></button>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 text-[15px] leading-relaxed">
        <div className="space-y-2">
          <p className="text-ink">{issues.length ? `I checked your setup. ${issues.length === 1 ? "One thing needs" : "These need"} your attention:` : "Ask me anything about getting your school set up."}</p>
          {issues.map((i) => (
            <div key={i.key} className="flex items-center gap-3 rounded-xl border border-line bg-panel-2 p-3">
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-ink">{i.title}</p><p className="text-xs text-ink-2">{i.detail}</p></div>
              <Link href={i.href} className="inline-flex min-h-[40px] shrink-0 items-center rounded-lg border border-emerald-500/50 px-3 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/10">{i.cta}</Link>
            </div>
          ))}
        </div>
        {messages.map((m, i) => m.role === "user"
          ? <p key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br bg-emerald-800 px-3.5 py-2.5 text-white">{m.content}</p>
          : <Answer key={i} text={m.content} />)}
        {partial && <Answer text={partial} />}
        {busy && !partial && <p className="flex items-center gap-2 text-sm text-ink-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Thinking</p>}
        <p role="status" className="sr-only">{busy ? "Answering" : messages.at(-1)?.role === "assistant" ? messages.at(-1)!.content : ""}</p>
        {error && <p role="alert" className="rounded-lg bg-amber-400/10 p-3 text-sm text-amber-200">{error}</p>}
      </div>

      {messages.length === 0 && (
        <div className="flex flex-wrap gap-2 px-4 pb-3">
          {STARTERS.map((s) => <button key={s} type="button" onClick={() => ask(s)} className="min-h-[40px] rounded-full border border-line px-3.5 text-left text-sm text-ink-2 hover:border-emerald-500 hover:text-ink">{s}</button>)}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void ask(input); }} className="mx-4 flex items-end gap-2 rounded-2xl border border-line bg-canvas p-2 focus-within:border-emerald-500">
        <label htmlFor="setup-question" className="sr-only">Ask about setup</label>
        <textarea id="setup-question" ref={field} rows={1} maxLength={MAX_QUESTION} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about setup"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(input); } }}
          className="field-sizing-content max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-base text-ink outline-none" />
        <button type="submit" disabled={busy || !input.trim()} aria-label="Send" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-canvas hover:bg-emerald-400 disabled:opacity-40"><ArrowUp className="h-5 w-5" aria-hidden /></button>
      </form>
      <p className="px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 text-center text-xs text-ink-2">AI can make mistakes. Need a person? <a href="mailto:support@flightlineos.com" className="font-semibold text-emerald-400 hover:underline">support@flightlineos.com</a></p>
    </aside>
  );
}
