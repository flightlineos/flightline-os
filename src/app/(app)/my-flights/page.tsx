import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePageSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function MyFlightsPage() {
  const session = await requirePageSession("/my-flights");
  if (session.appRole !== "student") {
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-xl font-semibold text-ink">My flights is for students</h1>
        <p className="mt-2 text-ink-2">Staff manage flights from <Link href="/dispatch" className="font-semibold underline">Dispatch</Link>.</p>
      </main>
    );
  }
  redirect("/");
}
