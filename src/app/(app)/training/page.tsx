import { redirect } from "next/navigation";
import { requirePageSession } from "@/lib/session";
import { homeFor } from "@/lib/auth/landing";
import { loadTrainingOverview } from "@/lib/training/load";
import TrainingBoard from "@/components/training/TrainingBoard";

export const dynamic = "force-dynamic";

export default async function TrainingPage() {
  const session = await requirePageSession("/training");
  if (session.appRole === "student") redirect(homeFor(session.appRole));
  let data;
  try {
    data = await loadTrainingOverview(session.locationId);
  } catch (e) {
    console.error("[training] load failed", e);
    return (
      <main className="mx-auto max-w-2xl p-3">
        <h1 className="text-xl font-bold text-ink">Training</h1>
        <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-4 text-sm text-red-200">Training records couldn&apos;t be loaded. Please try again in a minute.</p>
      </main>
    );
  }
  return <TrainingBoard data={data} viewerRole={session.appRole} />;
}
