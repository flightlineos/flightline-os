// Shared by server (layout) and client (postMessage origin check). No secrets here.
// Keep DEFAULT list in sync with next.config.mjs.
export const DEFAULT_PARENT_ORIGINS = ["https://*.gohighlevel.com", "https://*.leadconnectorhq.com"];

export function parseExtraOrigins(raw: string): string[] {
  return raw.split(/\s+/).filter((o) => /^https?:\/\//.test(o));
}

/** Matches an exact origin, or "https://*.example.com" (one or more subdomain labels, no port). */
export function originMatches(origin: string, pattern: string): boolean {
  if (!pattern.includes("*")) return origin === pattern;
  const m = pattern.match(/^https:\/\/\*\.(.+)$/);
  if (!m) return false;
  try {
    const u = new URL(origin);
    return u.protocol === "https:" && u.port === "" && u.hostname.endsWith("." + m[1]);
  } catch {
    return false;
  }
}
