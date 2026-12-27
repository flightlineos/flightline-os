"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, MousePointerClick, Plane, Plus, Send } from "lucide-react";
import { debriefPush } from "@/lib/training/debrief";
import { CURSOR_HIDDEN, FakeCursor, pointAt, useAutoplay, usePrefersReducedMotion, type CursorState } from "./autoplay";

/**
 * The landing page's lesson notes, playing themselves: after a flight the instructor taps what was
 * covered, adds one of their own, types what to work on and what's next, and sends it. Then it shows
 * what the next instructor sees. Same look as the real DebriefForm, with sample data. Hands-off.
 */
const CHIPS = ["Preflight", "Radio calls", "Pattern work", "Slow flight", "Power-off stalls", "Power-on stalls", "Steep turns", "Ground reference", "Emergency procedures"];
const PICK = ["Steep turns", "Slow flight", "Power-off stalls"];
const OWN = "Turns around a point";
const WORK = "Holding altitude in steep turns (±100 ft)";
const NEXT = "Power-on stalls, then pattern work";
const STUDENT = "Sam";
const CFI = "Maria Ortiz";
const field = "w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm text-ink";
const lbl = "mb-1 block text-xs font-medium text-ink-2";
const caret = <span className="ml-px inline-block h-4 w-px translate-y-0.5 animate-pulse bg-ink" />;

type Phase = "form" | "sent";

export default function DemoDebrief() {
  const reduced = usePrefersReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [covered, setCovered] = useState<string[]>([]);
  const [extra, setExtra] = useState("");
  const [workOn, setWorkOn] = useState("");
  const [nextUp, setNextUp] = useState("");
  const [typing, setTyping] = useState<"extra" | "work" | "next" | null>(null);
  const [phase, setPhase] = useState<Phase>("form");
  const [caption, setCaption] = useState("Right after landing, on the instructor's phone…");
  const [cursor, setCursor] = useState<CursorState>(CURSOR_HIDDEN);

  useAutoplay(box, reduced ? null : async (wait) => {
    const el = (k: string) => box.current?.querySelector<HTMLElement>(`[data-k="${k}"]`) ?? null;
    const goTo = async (k: string, fx = 0.5, fy = 0.5) => {
      const target = el(k);
      if (!box.current || !target) return;
      setCursor((c) => ({ ...c, ...pointAt(box.current!, target, fx, fy), shown: true }));
      await wait(750);
    };
    const click = async () => { setCursor((c) => ({ ...c, pressed: true })); await wait(200); setCursor((c) => ({ ...c, pressed: false })); };
    const type = async (text: string, set: (v: string) => void) => {
      for (let i = 1; i <= text.length; i++) { set(text.slice(0, i)); await wait(text[i - 1] === " " ? 70 : 42); }
    };

    // ---- reset
    setPhase("form"); setCovered([]); setExtra(""); setWorkOn(""); setNextUp(""); setTyping(null);
    setCaption("Right after landing, on the instructor's phone…");
    if (box.current) { const b = box.current.getBoundingClientRect(); setCursor({ x: b.width * 0.75, y: b.height * 0.85, pressed: false, shown: false }); }
    await wait(1500);

    // ---- 1. tap what was covered
    setCaption("Tap what you covered.");
    for (const c of PICK) {
      await goTo(`chip-${c}`);
      await click(); setCovered((cur) => [...cur, c]);
      await wait(350);
    }

    // ---- 2. add one of their own
    setCaption("Add anything that isn't on the list. It's saved for next time.");
    await goTo("extra", 0.92);
    await click(); setTyping("extra");
    await type(OWN, setExtra);
    await wait(300);
    await goTo("add");
    await click(); setTyping(null); setExtra(""); setCovered((cur) => [...cur, OWN]);
    await wait(600);

    // ---- 3. one line each: work on, next lesson
    setCaption("One line on what to work on, one on what's next.");
    await goTo("work", 0.95, 0.75);
    await click(); setTyping("work");
    await type(WORK, setWorkOn);
    await wait(400);
    await goTo("next", 0.95);
    await click(); setTyping("next");
    await type(NEXT, setNextUp);
    setTyping(null);
    await wait(500);

    // ---- 4. send
    await goTo("send");
    await click();
    setPhase("sent");
    setCursor((c) => ({ ...c, shown: false }));
    setCaption(`Sent to ${STUDENT}'s phone and email. The next instructor sees it before the flight.`);
    await wait(4500);
    setCaption("About 30 seconds, start to finish. Click to try it yourself.");
    await wait(2500);
  }, [reduced]);

  const showSent = reduced || phase === "sent";
  const finalCovered = reduced ? [...PICK, OWN] : covered;
  // The real notification text, built the same way the app builds it.
  const push = debriefPush({ reservationId: "demo", cfiName: CFI, covered: finalCovered, workOn: WORK, nextUp: NEXT });

  return (
    <Link href="/demo" aria-label="Watch an instructor write lesson notes after a flight. Open the live demo to try it yourself."
      className="group block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400">
      <div ref={box} className="relative overflow-hidden rounded-xl">
        <div inert className="h-[540px] select-none sm:h-[468px]">
          {!showSent ? (
            <div aria-hidden className="space-y-2.5 rounded-xl border border-line bg-canvas/60 p-3">
              <div>
                <p className="text-sm font-bold text-ink">Lesson notes for {STUDENT}</p>
                <p className="text-[11px] text-ink-3">Sent to {STUDENT}&apos;s phone and email, and shown on their next flight as &ldquo;Last time&rdquo;.</p>
              </div>
              <div>
                <p className={lbl}>Covered</p>
                <div className="flex flex-wrap gap-1.5">
                  {[...CHIPS, ...(covered.includes(OWN) ? [OWN] : [])].map((c) => {
                    const on = covered.includes(c);
                    return <span key={c} data-k={`chip-${c}`} className={`inline-flex min-h-[30px] items-center rounded-full border px-2.5 text-xs font-medium transition-colors ${on ? "border-emerald-500 bg-emerald-500 text-canvas" : "border-line bg-panel-2 text-ink"}`}>{c}</span>;
                  })}
                </div>
                <div className="mt-2 flex gap-2">
                  <div data-k="extra" className={`${field} flex h-9 items-center ${typing === "extra" ? "border-sky-400" : ""}`}>{extra ? <span>{extra}</span> : <span className="text-ink-3">Add another…</span>}{typing === "extra" && caret}</div>
                  <span data-k="add" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-panel-2 text-ink"><Plus className="h-4 w-4" /></span>
                </div>
              </div>
              <div>
                <p className={lbl}>Work on</p>
                <div data-k="work" className={`${field} min-h-[56px] ${typing === "work" ? "border-sky-400" : ""}`}>{workOn ? <span>{workOn}</span> : <span className="text-ink-3">e.g. Holding altitude in steep turns (±100 ft)</span>}{typing === "work" && caret}</div>
              </div>
              <div>
                <p className={lbl}>Next lesson</p>
                <div data-k="next" className={`${field} flex h-9 items-center ${typing === "next" ? "border-sky-400" : ""}`}>{nextUp ? <span>{nextUp}</span> : <span className="text-ink-3">e.g. Power-on stalls, then pattern work</span>}{typing === "next" && caret}</div>
              </div>
              <span data-k="send" className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-bold text-canvas"><Send className="h-4 w-4" /> Send to {STUDENT}</span>
            </div>
          ) : (
            <div aria-hidden className="flex h-full flex-col justify-center space-y-3">
              <p className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm font-semibold text-emerald-200"><CheckCircle2 className="h-4 w-4 shrink-0" /> Sent to {STUDENT}&apos;s phone and email</p>
              <p className="pt-1 text-xs font-medium text-ink-3">On {STUDENT}&apos;s phone:</p>
              <div className="flex gap-3 rounded-2xl border border-line bg-panel-2/90 p-3 shadow-lg">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-canvas"><Plane className="h-5 w-5" /></span>
                <div className="min-w-0 text-xs">
                  <p className="flex justify-between gap-2"><span className="font-bold text-ink">{push.title}</span><span className="text-ink-3">now</span></p>
                  <p className="mt-0.5 text-ink-2">{push.body}</p>
                </div>
              </div>
              <p className="pt-1 text-xs font-medium text-ink-3">What the next instructor sees when they open {STUDENT}&apos;s flight:</p>
              <div className="rounded-xl border border-sky-400/30 bg-sky-400/[0.06] p-3 text-sm">
                <p className="text-xs font-bold uppercase tracking-wide text-sky-300">Last time</p>
                <p className="mt-0.5 text-xs text-ink-3">Tue, Dec 8 · with {CFI} · N172SP</p>
                <p className="mt-2 flex flex-wrap gap-1">{finalCovered.map((c) => <span key={c} className="rounded-md bg-panel px-1.5 py-0.5 text-xs font-medium text-ink">{c}</span>)}</p>
                <p className="mt-2"><span className="font-semibold text-amber-200">Work on: </span><span className="text-ink">{WORK}</span></p>
                <p className="mt-1"><span className="font-semibold text-emerald-300">Next: </span><span className="text-ink">{NEXT}</span></p>
              </div>
            </div>
          )}
        </div>
        <div className="mt-3 flex min-h-[48px] items-center justify-between gap-3 rounded-xl border border-line bg-panel/70 px-3 py-2 text-xs text-ink-2">
          <span className="flex min-w-0 items-center gap-1.5" aria-live="off">
            <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-vfr" aria-hidden />
            <span className="line-clamp-2">{reduced ? "Sample lesson notes, as the next instructor sees them." : caption}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-vfr group-hover:underline">Try it <ArrowRight className="h-3.5 w-3.5" aria-hidden /></span>
        </div>
        <FakeCursor {...cursor} />
      </div>
    </Link>
  );
}
