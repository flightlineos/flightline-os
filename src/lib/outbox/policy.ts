/** Pure outbox policy: URL allowlist (SSRF guard), retry backoff, response classification. */

const DEFAULT_HOST_SUFFIXES = ["leadconnectorhq.com", "gohighlevel.com"];

export type UrlCheck = { ok: true; url: string } | { ok: false; reason: string };

/**
 * The webhook URL is tenant-configured and fetched by OUR server, so it must not be able to point at
 * internal services (SSRF). https only, no credentials, default port, and the host must be GHL's
 * (or an explicitly allowed white-label host).
 */
export function validateWebhookUrl(raw: string, extraHosts: string[] = []): UrlCheck {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { ok: false, reason: "Not a valid URL" };
  }
  if (u.protocol !== "https:") return { ok: false, reason: "Webhook URL must use https" };
  if (u.username || u.password) return { ok: false, reason: "Webhook URL must not contain credentials" };
  if (u.port && u.port !== "443") return { ok: false, reason: "Webhook URL must use the default https port" };
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (/^[\d.]+$/.test(host) || host.includes(":") || host === "localhost") {
    return { ok: false, reason: "Webhook URL must use a hostname, not an IP address" };
  }
  const allowed = [...DEFAULT_HOST_SUFFIXES, ...extraHosts.map((h) => h.toLowerCase().trim()).filter(Boolean)];
  if (!allowed.some((s) => host === s || host.endsWith("." + s))) {
    return { ok: false, reason: "Webhook host is not an allowed GoHighLevel domain" };
  }
  return { ok: true, url: u.toString() };
}

export const MAX_ATTEMPTS = 8;

/** Delay before the next attempt, given the attempt number that just failed (1-based): 1m,2m,4m,...,1h cap. */
export function backoffSeconds(attempt: number): number {
  return Math.min(60 * 2 ** Math.max(0, attempt - 1), 3600);
}

export type Outcome =
  | { kind: "sent" }
  | { kind: "retry"; error: string }
  | { kind: "failed"; error: string };

/** 2xx = delivered. 408/425/429/5xx and network errors retry. Other 4xx and 3xx are permanent. */
export function classifyStatus(status: number): Outcome {
  if (status >= 200 && status < 300) return { kind: "sent" };
  if (status === 408 || status === 425 || status === 429 || status >= 500) return { kind: "retry", error: `HTTP ${status}` };
  return { kind: "failed", error: `HTTP ${status}` };
}

/** Turns a retryable outcome into a permanent failure once attempts are exhausted. */
export function applyAttemptLimit(o: Outcome, attemptsSoFar: number): Outcome {
  return o.kind === "retry" && attemptsSoFar >= MAX_ATTEMPTS ? { kind: "failed", error: `${o.error} (gave up after ${attemptsSoFar} attempts)` } : o;
}
