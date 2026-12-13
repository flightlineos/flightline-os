"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Landing-page animations: a script that loops forever, but only spends time while the element is
 * on screen and the tab is visible (so it never plays to nobody and always starts where you look).
 */
export type Script = (wait: (ms: number) => Promise<void>) => Promise<void>;
const CANCELLED = Symbol("cancelled");

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(q.matches);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

export function useAutoplay(target: React.RefObject<HTMLElement | null>, script: Script | null, deps: unknown[]) {
  const visible = useRef(false);
  const scriptRef = useRef(script);
  scriptRef.current = script;

  useEffect(() => {
    if (!scriptRef.current) return;
    let cancelled = false;
    // Observed here (not once on mount) so it attaches after a loading placeholder is replaced.
    let io: IntersectionObserver | null = null;
    if (target.current) {
      io = new IntersectionObserver(([e]) => { visible.current = e.isIntersecting; }, { threshold: 0.3 });
      io.observe(target.current);
    }
    const wait = (ms: number) => new Promise<void>((resolve, reject) => {
      let left = ms;
      const tick = () => {
        if (cancelled) return reject(CANCELLED);
        if (visible.current && document.visibilityState === "visible") left -= 50;
        if (left <= 0) resolve(); else setTimeout(tick, 50);
      };
      setTimeout(tick, 50);
    });
    (async () => {
      while (!cancelled) {
        try {
          await scriptRef.current?.(wait);
        } catch (e) {
          if (e === CANCELLED) return;
          console.error("[landing] animation", e);
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
    })();
    return () => { cancelled = true; io?.disconnect(); visible.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export type CursorState = { x: number; y: number; pressed: boolean; shown: boolean };
export const CURSOR_HIDDEN: CursorState = { x: 0, y: 0, pressed: false, shown: false };

/** Where to put the cursor tip to "point at" an element, relative to the animation's box. */
export function pointAt(box: HTMLElement, el: HTMLElement, fx = 0.6, fy = 0.6): { x: number; y: number } {
  const b = box.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { x: r.left - b.left + r.width * fx, y: r.top - b.top + r.height * fy };
}

/** A mouse pointer that glides between targets and "clicks" with a ripple. Decorative only. */
export function FakeCursor({ x, y, pressed, shown }: CursorState) {
  return (
    <div aria-hidden className="pointer-events-none absolute left-0 top-0 z-50 transition-[transform,opacity] duration-700 ease-in-out"
      style={{ transform: `translate(${x}px, ${y}px)`, opacity: shown ? 1 : 0 }}>
      {pressed && <span className="absolute -left-3 -top-3 h-6 w-6 animate-ping rounded-full bg-emerald-300/60" />}
      <svg width="22" height="22" viewBox="0 0 24 24" className={`drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)] transition-transform duration-150 ${pressed ? "scale-75" : "scale-100"}`} style={{ transformOrigin: "2px 2px" }}>
        <path d="M2 2l7.5 19 2.6-7.9L20 10.5z" fill="white" stroke="#0b111a" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
