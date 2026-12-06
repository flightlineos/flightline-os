export default function Loading() {
  return (
    <main className="mx-auto max-w-xl space-y-3 p-3" aria-busy="true">
      <div className="h-12 w-1/2 animate-pulse rounded-lg bg-panel-2" />
      <div className="h-32 animate-pulse rounded-xl bg-panel-2" />
      <div className="h-32 animate-pulse rounded-xl bg-panel-2" />
    </main>
  );
}
