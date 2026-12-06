import { requirePageSession } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { loadFlightLine } from "@/lib/flightline/load";
import FlightLineClient from "@/components/flightline/FlightLineClient";

export const dynamic = "force-dynamic";

export default async function FlightLinePage() {
  const session = await requirePageSession("/flight-line");
  if (session.appRole === "student") {
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-xl font-semibold text-ink">Flight line is for staff</h1>
        <p className="mt-2 text-ink-2">Check in your solo flights from My flights.</p>
      </main>
    );
  }
  const { supabase, locationId } = await createTenantSupabaseClient();
  const data = await loadFlightLine(supabase, locationId);
  return <FlightLineClient data={data} />;
}
