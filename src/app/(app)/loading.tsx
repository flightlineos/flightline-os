/** Shown the instant you switch tabs, while the server renders the page. */
export default function Loading() {
  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4 md:p-6" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-panel-2" />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="h-24 animate-pulse rounded-xl bg-panel-2" />
        <div className="h-24 animate-pulse rounded-xl bg-panel-2" />
        <div className="h-24 animate-pulse rounded-xl bg-panel-2" />
      </div>
      <div className="h-80 animate-pulse rounded-xl bg-panel-2" />
    </main>
  );
}
