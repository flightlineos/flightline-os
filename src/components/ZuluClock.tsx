"use client";

import { useEffect, useState } from "react";

/** UTC clock for the top bar (EFB style, "17:42Z"). Renders a placeholder until mounted so server and client markup match. */
export default function ZuluClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  const text = now ? `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}Z` : "--:--Z";
  return (
    <time dateTime={now?.toISOString()} title="Current time in UTC" suppressHydrationWarning className="font-mono text-sm font-semibold tabular-nums text-ink-2">
      {text}
    </time>
  );
}
