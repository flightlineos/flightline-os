import { env, isDevAuthEnabled } from "@/lib/env";
import { DEFAULT_PARENT_ORIGINS, parseExtraOrigins } from "@/lib/ghl/origins";
import GhlSessionBootstrap from "@/components/GhlSessionBootstrap";

export const dynamic = "force-dynamic";

// Only same-site relative paths; blocks open redirects like //evil.com or https://evil.com
function safeNext(v: string | undefined): string {
  return v && /^\/(?!\/)[\w\-./?=&%]*$/.test(v) ? v : "/whoami";
}

export default async function ConnectPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const allowedOrigins = [...DEFAULT_PARENT_ORIGINS, ...parseExtraOrigins(env().GHL_FRAME_ANCESTORS)];
  return (
    <GhlSessionBootstrap
      mode="gate"
      allowedOrigins={allowedOrigins}
      next={safeNext(next)}
      devLoginUrl={isDevAuthEnabled() ? "/api/dev/login?role=dispatcher" : null}
    />
  );
}
