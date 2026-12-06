import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

/**
 * SERVICE-ROLE client: bypasses RLS. Allowed ONLY for the outbox dispatcher and cron jobs.
 * Never import this from request-time code (pages, actions). Every query made with it must filter
 * by the row's own ghl_location_id explicitly.
 */
const Env = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
});

let client: SupabaseClient | undefined;
export function createServiceClient(): SupabaseClient {
  if (!client) {
    const e = Env.parse(process.env);
    client = createClient(e.SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return client;
}
