export default function Loading() {
  return (
    <main className="mx-auto max-w-[110rem] space-y-3 p-3 md:p-4" aria-busy="true">
      <div className="h-12 w-2/3 animate-pulse rounded-lg bg-panel-2" />
      <div className="h-32 animate-pulse rounded-lg bg-panel-2" />
      <div className="h-[28rem] animate-pulse rounded-lg bg-panel-2" />
    </main>
  );
}
