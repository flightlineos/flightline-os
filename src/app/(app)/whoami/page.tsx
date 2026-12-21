import { requirePageSession } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";

export const dynamic = "force-dynamic";

// Smoke-test page: proves session + minted JWT + RLS isolation end to end.
export default async function WhoAmI() {
  await requirePageSession("/whoami");
  const { supabase, session, locationId } = await createTenantSupabaseClient();

  const [aircraft, people] = await Promise.all([
    supabase.from("aircraft").select("tail_number, status").eq("ghl_location_id", locationId).is("retired_at", null),
    supabase.from("people").select("full_name, role").eq("ghl_location_id", locationId),
  ]);

  return (
    <main className="mx-auto max-w-md space-y-4 p-4 text-sm">
      <h1 className="text-lg font-semibold">Session</h1>
      <pre className="overflow-x-auto rounded-lg bg-panel-2 p-3">{JSON.stringify(session, null, 2)}</pre>
      <h2 className="font-semibold">Aircraft visible under RLS</h2>
      <pre className="overflow-x-auto rounded-lg bg-panel-2 p-3">
        {JSON.stringify(aircraft.error ? { error: aircraft.error.message } : aircraft.data, null, 2)}
      </pre>
      <h2 className="font-semibold">People visible under RLS</h2>
      <pre className="overflow-x-auto rounded-lg bg-panel-2 p-3">
        {JSON.stringify(people.error ? { error: people.error.message } : people.data, null, 2)}
      </pre>
    </main>
  );
}
