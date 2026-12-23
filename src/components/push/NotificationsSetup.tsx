"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, CheckCircle2, Download, Loader2, Share, SquarePlus, X } from "lucide-react";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const DISMISS_KEY = "flightline:notif-prompt-dismissed";

type State = "loading" | "off-feature" | "unsupported" | "ios-install" | "denied" | "off" | "on";
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

async function save(sub: PushSubscription): Promise<boolean> {
  const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
  return res.ok;
}

/**
 * Turn app notifications on or off for this device, with the install steps each phone needs.
 * variant "card": the Profile page section. variant "prompt": a dismissible nudge that only shows
 * while notifications are off (or the iPhone app isn't installed yet).
 */
export default function NotificationsSetup({ variant = "card" }: { variant?: "card" | "prompt" }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [dismissed, setDismissed] = useState(true);

  const check = useCallback(async () => {
    if (!PUBLIC_KEY) return setState("off-feature");
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;
    if (!supported) return setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
    if (Notification.permission === "denied") return setState("denied");
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { save(sub).catch(() => undefined); setState("on"); } // re-link in case another account used this phone
    else setState("off");
  }, []);

  useEffect(() => {
    setDismissed(variant === "prompt" && window.localStorage.getItem(DISMISS_KEY) === "1");
    check().catch(() => setState("unsupported"));
    const onPrompt = (e: Event) => { e.preventDefault(); setInstall(e as InstallEvent); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, [check, variant]);

  async function turnOn() {
    setBusy(true); setMsg(null);
    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }));
      if (!(await save(sub))) { await sub.unsubscribe().catch(() => undefined); setMsg({ ok: false, text: "Couldn't turn notifications on. Please try again." }); return; }
      setState("on");
      setMsg({ ok: true, text: "Notifications are on for this device." });
    } catch {
      setMsg({ ok: false, text: "This browser couldn't turn notifications on." });
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true); setMsg(null);
    try {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      setMsg(out.ok ? { ok: true, text: "Sent. It should pop up in a few seconds." } : { ok: false, text: out.message ?? "Couldn't send a test." });
    } finally {
      setBusy(false);
    }
  }

  async function installApp() {
    if (!install) return;
    await install.prompt();
    await install.userChoice.catch(() => undefined);
    setInstall(null);
  }

  if (state === "loading" || state === "off-feature") return null;
  if (variant === "prompt" && (dismissed || state === "on" || state === "unsupported" || state === "denied")) return null;

  const btn = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-60";
  const primary = `${btn} bg-emerald-500 text-canvas hover:bg-emerald-400`;
  const secondary = `${btn} border border-line text-ink-2 hover:border-emerald-500 hover:text-ink`;

  const body = (
    <>
      {state === "ios-install" && (
        <div className="space-y-2 text-sm text-ink-2">
          <p>On iPhone, notifications work once Flightline is on your Home Screen:</p>
          <ol className="space-y-1.5">
            <li className="flex items-center gap-2"><span className="font-mono text-xs text-ink-3">1</span> Tap <Share className="inline h-4 w-4 text-sky-400" aria-label="Share" /> <strong className="text-ink">Share</strong> in Safari&apos;s toolbar</li>
            <li className="flex items-center gap-2"><span className="font-mono text-xs text-ink-3">2</span> Choose <SquarePlus className="inline h-4 w-4 text-ink" aria-hidden /> <strong className="text-ink">Add to Home Screen</strong></li>
            <li className="flex items-center gap-2"><span className="font-mono text-xs text-ink-3">3</span> Open Flightline from your Home Screen and turn notifications on there</li>
          </ol>
        </div>
      )}
      {state === "unsupported" && <p className="text-sm text-ink-2">This browser can&apos;t show notifications. Try Chrome, Edge, Firefox or Safari (on iPhone, add Flightline to your Home Screen first). You&apos;ll still get everything by email.</p>}
      {state === "denied" && <p className="text-sm text-ink-2">Notifications are blocked for Flightline in this browser&apos;s settings. Allow them for this site (or for the Flightline app in your phone&apos;s Settings → Notifications), then come back here.</p>}
      {state === "off" && <p className="text-sm text-ink-2">Get bookings, changes, weather holds and day-before reminders on your lock screen. Email keeps working either way.</p>}
      {state === "on" && <p className="flex items-center gap-2 text-sm text-emerald-200"><CheckCircle2 className="h-4 w-4" aria-hidden /> On for this device. Bookings, changes, weather holds and reminders will pop up here.</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {state === "off" && <button type="button" onClick={turnOn} disabled={busy} className={primary}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Bell className="h-4 w-4" aria-hidden />} Turn on notifications</button>}
        {state === "on" && variant === "card" && <>
          <button type="button" onClick={test} disabled={busy} className={secondary}>Send a test</button>
          <button type="button" onClick={turnOff} disabled={busy} className={secondary}><BellOff className="h-4 w-4" aria-hidden /> Turn off</button>
        </>}
        {install && <button type="button" onClick={installApp} className={secondary}><Download className="h-4 w-4" aria-hidden /> Install the app</button>}
        {msg && <span role="status" className={`text-xs ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</span>}
      </div>
    </>
  );

  if (variant === "prompt") {
    return (
      <section aria-label="Get notifications" className="relative rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 pr-12">
        <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Bell className="h-4 w-4 text-emerald-400" aria-hidden /> {state === "ios-install" ? "Get Flightline on your Home Screen" : "Get flight alerts on your phone"}</h2>
        <div className="mt-1">{body}</div>
        <button type="button" onClick={() => { window.localStorage.setItem(DISMISS_KEY, "1"); setDismissed(true); }} aria-label="Not now" className="absolute right-2 top-2 inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink-3 hover:text-ink"><X className="h-4 w-4" aria-hidden /></button>
      </section>
    );
  }
  return <div>{body}</div>;
}
