"use client";

import { useEffect } from "react";
import { SRC_COOKIE, SRC_MAX_AGE, decodeSource, detectSource, encodeSource } from "@/lib/founder/source";

/**
 * Public pages only (landing, demo, trial). Remembers where this visitor first came from (first-party cookie,
 * so a later demo or trial signup can be credited to it) and counts one visit per page per day. No personal data.
 */
export default function VisitTracker({ path }: { path: "/" | "/demo" | "/trial" }) {
  useEffect(() => {
    try {
      const host = window.location.hostname;
      if (host === "localhost" || host === "127.0.0.1" || navigator.webdriver) return;
      const current = decodeSource(document.cookie.split("; ").find((c) => c.startsWith(`${SRC_COOKIE}=`))?.slice(SRC_COOKIE.length + 1));
      const seen = detectSource(window.location.search, document.referrer, host);
      // First touch wins, except a tagged link (utm/ref/ad click) replaces a plain "direct".
      const keep = current && !(current.source === "direct" && seen && seen.source !== "direct") ? current : null;
      const src = keep ?? seen ?? current ?? { source: "direct", campaign: null };
      if (!keep) document.cookie = `${SRC_COOKIE}=${encodeSource(src)}; Max-Age=${SRC_MAX_AGE}; Path=/; SameSite=Lax; Secure`;

      const day = new Date().toISOString().slice(0, 10);
      const key = `fl_v:${day}`; // one visit per browser per day, credited to the page they landed on
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
      const body = JSON.stringify({ path, source: src.source });
      if (!navigator.sendBeacon?.("/api/track", new Blob([body], { type: "application/json" }))) {
        fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
      }
    } catch {}
  }, [path]);
  return null;
}
