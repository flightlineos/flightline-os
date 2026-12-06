"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { refreshWeatherFlags } from "@/lib/weather/actions";

/**
 * Keeps the grid live without a manual refresh:
 *  - on load and every 5 min (the weather cache TTL): re-evaluate flights in view, then re-read;
 *  - every 60 s and when the tab regains focus: just re-read (cheap), so new/changed bookings
 *    (including students' background-evaluated flags) show up quickly.
 */
export default function AutoRefresh({ fromIso, hours }: { fromIso: string; hours: number }) {
  const router = useRouter();
  const [updated, setUpdated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const tick = async (evaluate: boolean) => {
      if (cancelled || document.visibilityState !== "visible") return;
      setBusy(true);
      let changed = true;
      if (evaluate) {
        try {
          const res = await refreshWeatherFlags({ fromIso, hours });
          changed = res.ok ? res.results.some((r) => r.changed) : false;
        } catch {
          changed = false;
        }
      }
      if (changed && !cancelled) router.refresh();
      if (!cancelled) {
        setUpdated(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
        setBusy(false);
      }
    };
    void tick(true);
    const quick = setInterval(() => void tick(false), 60_000);
    const full = setInterval(() => void tick(true), 5 * 60_000);
    const onVisible = () => void tick(false);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(quick);
      clearInterval(full);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fromIso, hours, router]);

  return (
    <p className="flex items-center gap-1 text-xs text-ink-3" role="status">
      <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden />
      {updated ? `Updated ${updated}` : "Checking weather…"}
    </p>
  );
}
