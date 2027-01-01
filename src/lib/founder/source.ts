// Where a visitor came from, worked out from the landing URL and the referring site. Pure (used in the browser
// and on the server). Stored first-touch in a cookie so the demo and trial signups can be credited to it.
import { TOPICS } from "@/lib/landing/topics";

export const SRC_COOKIE = "fl_src";
export const SRC_MAX_AGE = 90 * 86_400; // seconds

export const TRACKED_PATHS: readonly string[] = ["/", "/demo", "/trial", "/switching", ...TOPICS.map((t) => `/${t.slug}`)];

export type LeadSource = { source: string; campaign: string | null };

const clean = (s: string | null | undefined, max = 40): string | null => {
  const v = (s ?? "").toLowerCase().trim().replace(/[^a-z0-9._:-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max);
  return v || null;
};

const KNOWN: [RegExp, string][] = [
  [/(^|\.)google\./, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
  [/(^|\.)search\.yahoo\.com$/, "yahoo"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, "facebook"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)reddit\.com$/, "reddit"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"],
  [/(^|\.)(t\.co|x\.com|twitter\.com)$/, "x"],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, "chatgpt"],
  [/(^|\.)perplexity\.ai$/, "perplexity"],
  [/(^|\.)claude\.ai$/, "claude"],
];

/**
 * The source for this page view, or null if it's a click within our own site (keep whatever was stored).
 * Order: explicit tags (utm_source, ref, ad click ids) → the referring site → "direct".
 */
export function detectSource(search: string, referrer: string, selfHost: string): LeadSource | null {
  const q = new URLSearchParams(search);
  const campaign = clean(q.get("utm_campaign"), 60);
  const utm = clean(q.get("utm_source"));
  if (utm) return { source: utm, campaign };
  const ref = clean(q.get("ref"));
  if (ref) return { source: `ref:${ref}`, campaign };
  if (q.get("gclid") || q.get("gbraid") || q.get("wbraid")) return { source: "google-ads", campaign };
  if (q.get("fbclid")) return { source: "facebook", campaign };
  let host = "";
  try { host = referrer ? new URL(referrer).hostname.toLowerCase().replace(/^www\./, "") : ""; } catch { host = ""; }
  const self = selfHost.toLowerCase().replace(/^www\./, "");
  if (host && (host === self || host.endsWith(`.${self}`))) return null;
  if (!host) return { source: "direct", campaign };
  for (const [re, name] of KNOWN) if (re.test(host)) return { source: name, campaign };
  return { source: clean(host) ?? "other", campaign };
}

export function encodeSource(s: LeadSource): string {
  return encodeURIComponent(s.campaign ? `${s.source}|${s.campaign}` : s.source);
}

export function decodeSource(raw: string | undefined | null): LeadSource | null {
  if (!raw) return null;
  let v = "";
  try { v = decodeURIComponent(raw); } catch { return null; }
  const [s, c] = v.split("|");
  const source = clean(s, 60);
  return source ? { source, campaign: clean(c, 60) } : null;
}
