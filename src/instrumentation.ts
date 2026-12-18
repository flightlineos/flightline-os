import type { Instrumentation } from "next";

/** Every uncaught server error (pages, API routes, server actions) lands in the founder dashboard's health box. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const digest = (err as { digest?: unknown } | null)?.digest;
  if (typeof digest === "string" && /^(NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK|DYNAMIC_SERVER_USAGE)/.test(digest)) return;
  const { recordEvent, errorText } = await import("@/lib/founder/events");
  await recordEvent("error", `${context.routeType} ${request.method} ${context.routePath}`, errorText(err));
};
