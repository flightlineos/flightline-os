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
  searchParams: Promise<{ next?: string; role?: string }>;
}) {
  const { next, role } = await searchParams;
  const portalRole = role === "student" ? "student" : "school";
  const defaultNext = portalRole === "student" ? "/student" : "/dispatch";
  const allowedOrigins = [...DEFAULT_PARENT_ORIGINS, ...parseExtraOrigins(env().GHL_FRAME_ANCESTORS)];
  return (
    <GhlSessionBootstrap
      mode="gate"
      role={portalRole}
      allowedOrigins={allowedOrigins}
      next={next ? safeNext(next) : defaultNext}
      devLoginUrl={isDevAuthEnabled() ? (portalRole === "student" ? "/api/dev/login?role=student" : "/api/dev/login?role=dispatcher") : null}
    />
  );
}
