"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

/** Keeps the grid live: re-reads the schedule every 60 s and when the tab regains focus. */
export default function AutoRefresh() {
  const router = useRouter();
  const [updated, setUpdated] = useState<string | null>(null);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      router.refresh();
      setUpdated(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
    };
    setUpdated(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
    const id = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router]);

  return (
    <p className="flex items-center gap-1 text-xs text-ink-3" role="status">
      <RefreshCw className="h-3.5 w-3.5" aria-hidden />
      {updated ? `Updated ${updated}` : "Loading…"}
    </p>
  );
}
