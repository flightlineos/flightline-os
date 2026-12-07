"use client";

export default function DispatchError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-md space-y-3 p-6">
      <h1 className="text-xl font-semibold text-ink">Couldn&apos;t load the dispatch grid</h1>
      <p className="text-ink-2">Check your connection and try again. If it keeps happening, <a href="/connect" className="underline">sign in again</a>.</p>
      <button type="button" onClick={reset} className="min-h-[48px] rounded-lg bg-emerald-500 px-4 font-semibold text-canvas">Try again</button>
    </main>
  );
}
