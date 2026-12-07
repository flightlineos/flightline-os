"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plane, RefreshCw, ShieldAlert } from "lucide-react";
import { originMatches } from "@/lib/ghl/origins";

type Props = {
  /** "gate": full-screen handshake, then router.replace(next). "sync": invisible re-check on every load. */
  mode: "gate" | "sync";
  role?: "student" | "school";
  allowedOrigins: string[];
  next?: string;
  devLoginUrl?: string | null;
};

type Status = "connecting" | "error" | "not_embedded";

const MESSAGES: Record<string, string> = {
  NOT_PROVISIONED: "Your GoHighLevel user hasn't been added to this flight school yet. Ask an admin to add you.",
  DECRYPT_FAILED: "Couldn't verify your GoHighLevel session. The app's shared secret may be misconfigured.",
  STALE_PAYLOAD: "Your GoHighLevel session data expired. Reload the page.",
  NO_LOCATION: "Select a sub-account in GoHighLevel before opening FlightLine.",
  BAD_ORIGIN: "Request blocked for security reasons.",
  COOKIES_BLOCKED: "Your browser blocked the session cookie. Allow third-party cookies for this app and try again.",
};

export default function GhlSessionBootstrap({ mode,
  role = "school", allowedOrigins, next = "/whoami", devLoginUrl }: Props) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("connecting");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);
  const originsKey = allowedOrigins.join(" ");

  useEffect(() => {
    if (window.parent === window) {
      setStatus("not_embedded");
      return;
    }
    setStatus("connecting");

    const patterns = originsKey.split(" ").filter(Boolean);
    let cancelled = false;
    let done = false;
    let tries = 0;
    let timer: ReturnType<typeof setInterval> | undefined;

    const ask = () => window.parent.postMessage({ message: "REQUEST_USER_DATA" }, "*");
    const fail = (code: string) => {
      if (cancelled) return;
      setStatus("error");
      setMessage(MESSAGES[code] ?? "Couldn't connect to GoHighLevel. Reload and try again.");
    };

    async function onMessage(e: MessageEvent) {
      if (e.source !== window.parent) return;
      if (!patterns.some((p) => originMatches(e.origin, p))) return;
      if (e.data?.message !== "REQUEST_USER_DATA_RESPONSE" || typeof e.data.payload !== "string") return;
      if (inFlight.current || done) return;
      inFlight.current = true;
      try {
        const res = await fetch("/api/auth/ghl", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ payload: e.data.payload }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.ok) return fail(json.code ?? "UNKNOWN");

        done = true;
        if (timer) clearInterval(timer);

        // Confirm the browser actually kept the partitioned cookie before navigating (avoids redirect loops).
        const check = await fetch("/api/auth/session", { credentials: "include", cache: "no-store" })
          .then((r) => r.json())
          .catch(() => ({ authenticated: false }));
        if (!check.authenticated) return fail("COOKIES_BLOCKED");

        if (cancelled) return;
        if (mode === "gate") router.replace(next);
        else if (json.changed) router.refresh();
      } catch {
        fail("NETWORK");
      } finally {
        inFlight.current = false;
      }
    }

    window.addEventListener("message", onMessage);
    ask();
    timer = setInterval(() => {
      tries += 1;
      if (done) return;
      if (tries > 10) {
        if (timer) clearInterval(timer);
        fail("TIMEOUT");
        return;
      }
      ask();
    }, 1000);

    return () => {
      cancelled = true;
      window.removeEventListener("message", onMessage);
      if (timer) clearInterval(timer);
    };
  }, [attempt, mode, next, originsKey, router]);

  // Sync mode is invisible unless something is wrong (isolation first: block on error).
  if (mode === "sync" && status !== "error") return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-canvas p-6 text-ink">
      <div className="w-full max-w-sm space-y-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-400"><Plane className="h-6 w-6" aria-hidden /></span>
        <div className="space-y-1"><h1 className="text-xl font-semibold">FlightLine OS</h1><p className="font-mono text-xs font-bold uppercase tracking-wider text-emerald-400">{role === "student" ? "Student Pilot Portal" : "School & Dispatch Portal"}</p></div>

        {status === "connecting" && (
          <p className="flex items-center justify-center gap-2 text-ink-2">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Connecting to GoHighLevel…
          </p>
        )}

        {status === "not_embedded" && (
          <div className="space-y-4">
            <p className="text-sm text-ink-2">{role === "student" ? "Sign in to view your upcoming flights, weather minimums, and pre-flight check-in." : "Sign in to manage fleet dispatch, aircraft squawks, and instructor schedules."}</p>
            {devLoginUrl ? (
              <a
                href={devLoginUrl}
                className="flex min-h-[48px] items-center justify-center rounded-lg bg-emerald-500 px-4 font-semibold text-canvas"
              >
                {role === "student" ? "Continue as Student" : "Continue as School / Dispatcher"}
              </a>
            ) : (
              <p className="rounded-lg border border-line bg-canvas/70 p-3 text-xs text-ink-3">
                Open from your GoHighLevel portal or start a 14-day trial from the home page to activate a session.
              </p>
            )}
            <div className="flex items-center justify-center gap-4 pt-1 text-xs text-ink-3">
              <a href={role === "student" ? "/connect?role=school&next=%2Fdispatch" : "/connect?role=student&next=%2Fstudent"} className="hover:text-ink underline">
                {role === "student" ? "Switch to School Sign In" : "Switch to Student Sign In"}
              </a>
              <span>•</span>
              <a href="/" className="hover:text-ink underline">Back to Home</a>
            </div>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-4">
            <p className="flex items-start gap-2 rounded-lg bg-red-950/60 p-3 text-left text-red-200">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> {message}
            </p>
            <button
              type="button"
              onClick={() => setAttempt((a) => a + 1)}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 font-semibold text-canvas"
            >
              <RefreshCw className="h-5 w-5" aria-hidden /> Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
