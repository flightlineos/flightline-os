import { requirePageSession } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { loadSquawks } from "@/lib/squawks/load";
import SquawkBoard from "@/components/squawks/SquawkBoard";

export const dynamic = "force-dynamic";

export default async function SquawksPage() {
  const session = await requirePageSession("/squawks");
  const { supabase, locationId } = await createTenantSupabaseClient();
  const data = await loadSquawks(supabase, locationId, session.appRole);
  return <SquawkBoard data={data} />;
}
