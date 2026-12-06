import { redirect } from "next/navigation";
import { requirePageSession } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { loadMaintenanceData } from "@/lib/maintenance/load";
import MaintenanceBoard from "@/components/maintenance/MaintenanceBoard";

export const dynamic = "force-dynamic";

export default async function MaintenancePage() {
  const session = await requirePageSession("/maintenance");
  if (session.appRole === "student") redirect("/my-flights");
  const { supabase, locationId } = await createTenantSupabaseClient();
  const data = await loadMaintenanceData(supabase, locationId, session.appRole);
  return <MaintenanceBoard data={data} />;
}
