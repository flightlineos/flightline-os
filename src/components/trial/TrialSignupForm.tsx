"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { INTRO_MONTHS, INTRO_PRICE_MONTHLY, PRICE_MONTHLY } from "@/lib/saas/founding-offer";

const TIMEZONES = [
  { value: "America/New_York", label: "Eastern (ET)" },
  { value: "America/Chicago", label: "Central (CT)" },
  { value: "America/Denver", label: "Mountain (MT)" },
  { value: "America/Phoenix", label: "Arizona (MST)" },
  { value: "America/Los_Angeles", label: "Pacific (PT)" },
  { value: "America/Anchorage", label: "Alaska (AKT)" },
  { value: "Pacific/Honolulu", label: "Hawaii (HST)" },
];

export default function TrialSignupForm({ intro = true }: { intro?: boolean }) {
  const [schoolName, setSchoolName] = useState("");
  const [homeIcao, setHomeIcao] = useState("");
  const [timezone, setTimezone] = useState("America/Chicago");
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/trial/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schoolName, homeIcao, timezone, ownerName, email, username, password }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; checkoutUrl?: string };
      if (!res.ok || !data.ok || !data.checkoutUrl) {
        setError(data.error || "Could not start your trial. Please try again.");
        setLoading(false);
        return;
      }
      window.location.href = data.checkoutUrl;
    } catch {
      setError("Network error starting trial. Please try again.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-line bg-panel p-6 shadow-xl">
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> 30-Day Free Trial - No Per-Aircraft Fees
        </span>
        <h2 className="mt-3 text-xl font-bold text-ink">Set up your flight school in 2 minutes</h2>
        <p className="mt-1 text-sm text-ink-3">
          Free for 30 days, then {intro ? <><span className="font-semibold text-ink">${INTRO_PRICE_MONTHLY}/mo</span> for your first {INTRO_MONTHS} months (${PRICE_MONTHLY}/mo flat rate after)</> : <span className="font-semibold text-ink">${PRICE_MONTHLY}/mo</span>}. Cancel anytime.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-3">Flight School or Club Name</label>
          <input
            type="text"
            required
            placeholder="e.g. Gulf Coast Flight Academy"
            value={schoolName}
            onChange={(e) => setSchoolName(e.target.value)}
            className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-3 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-3">Home Airport (ICAO)</label>
            <input
              type="text"
              required
              maxLength={4}
              placeholder="KLSE"
              value={homeIcao}
              onChange={(e) => setHomeIcao(e.target.value.toUpperCase())}
              className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 font-mono text-sm uppercase text-ink placeholder:text-ink-3 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-3">Local Timezone</label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="h-11 w-full rounded-xl border border-line bg-canvas px-3 text-sm text-ink focus:border-emerald-500 focus:outline-none"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>{tz.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-3">Your Full Name</label>
          <input
            type="text"
            required
            placeholder="Chief CFI / Owner Name"
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-3 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-3">Work Email</label>
          <input
            type="email"
            required
            placeholder="you@flightschool.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-describedby="email-note"
            className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-3 focus:border-emerald-500 focus:outline-none"
          />
          <p id="email-note" className="mt-1.5 text-xs text-ink-3">Students&apos; replies to booking emails, reminders and receipts come to this address (you can change it later on the Billing page). FlightLine sends the emails for you; we never send from or access your inbox.</p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-3">Username</label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,31}"
              title="3-32 characters: letters, numbers, dots, dashes or underscores"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="e.g. kvance"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-3 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-3">Password</label>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="8+ characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-3 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-base font-bold text-white transition hover:bg-emerald-500 disabled:opacity-60"
      >
        {loading ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Setting up your trial...
          </>
        ) : (
          <>
            Start 30-Day Free Trial <ArrowRight className="h-5 w-5" aria-hidden />
          </>
        )}
      </button>

      <p className="text-center text-xs text-ink-3">
        By starting your trial you agree to the <Link href="/terms" target="_blank" className="underline hover:text-ink">Terms of Service</Link> and <Link href="/privacy" target="_blank" className="underline hover:text-ink">Privacy Policy</Link>.
      </p>
      <p className="flex items-center justify-center gap-1.5 text-center text-xs text-ink-3">
        <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden /> Unlimited aircraft, CFIs and students included.
      </p>
    </form>
  );
}
