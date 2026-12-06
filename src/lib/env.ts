import "server-only";
import { z } from "zod";
const flag = z.string().optional().transform((v) => v === "true");
const EnvSchema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_JWT_SECRET: z.string().min(32),
  GHL_SHARED_SECRET: z.string().default("standalone_local_secret_unused"),
  SESSION_SECRET: z.string().min(32),
  APP_URL: z.string().url(),
  GHL_FRAME_ANCESTORS: z.string().default(""),
  GHL_REQUIRE_TIMESTAMP: flag,
  GHL_WEBHOOK_HOSTS: z.string().default(""),
  CRON_SECRET: z.string().min(16).optional(),
  ENABLE_DEV_AUTH: flag,
  DEV_GHL_LOCATION_ID: z.string().default("dev_location_001"),
});
export type Env = z.infer<typeof EnvSchema>;
let cached: Env | undefined;
export function env(): Env {
  if (!cached) {
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const keys = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
      throw new Error(`Invalid or missing environment variables: ${keys}`);
    }
    cached = parsed.data;
  }
  return cached;
}
export function isDevAuthEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && env().ENABLE_DEV_AUTH;
}
