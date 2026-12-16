import "server-only";
import dns from "node:dns/promises";
import net from "node:net";
import { isPrivateAddress, normalizeCalendarUrl } from "./url-policy";

export { normalizeCalendarUrl };

// Fetching a URL a user typed in: only public https hosts, few redirects, a timeout and a size cap,
// so a calendar link can't be used to reach FlightLine's own network or tie up the server.

const MAX_BYTES = 5 * 1024 * 1024;

async function assertPublic(u: URL): Promise<void> {
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) { if (isPrivateAddress(host)) throw new Error("That address isn't allowed."); return; }
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error("That address isn't allowed.");
  const addrs = await dns.lookup(host, { all: true }).catch(() => [] as { address: string }[]);
  if (addrs.length === 0) throw new Error("We couldn't find that web address.");
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new Error("That address isn't allowed.");
}

/** The body of a public https calendar URL as text. Throws an Error with a message fit to show the user. */
export async function fetchCalendarText(input: string): Promise<string> {
  const first = normalizeCalendarUrl(input);
  if (!first) throw new Error("Use the calendar's https:// or webcal:// link.");
  let u: URL = first;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(u);
    const res: Response = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { Accept: "text/calendar, text/plain;q=0.9, */*;q=0.1", "User-Agent": "FlightLine-Calendar/1.0" } });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      const nu = next ? normalizeCalendarUrl(new URL(next, u).toString()) : null;
      if (!nu) throw new Error("That calendar link redirects somewhere we can't follow.");
      u = nu;
      continue;
    }
    if (res.status === 401 || res.status === 403 || res.status === 404) throw new Error("The calendar wasn't found. Copy the private (secret) iCal address again.");
    if (!res.ok || !res.body) throw new Error(`The calendar server answered with an error (${res.status}). Try again later.`);
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error("That calendar is too large to read."); }
      chunks.push(value);
    }
    const text = Buffer.concat(chunks).toString("utf8");
    if (!/BEGIN:VCALENDAR/i.test(text.slice(0, 2000))) throw new Error("That link isn't a calendar (.ics) file. Use the iCal address, not the web page link.");
    return text;
  }
  throw new Error("That calendar link redirects too many times.");
}
