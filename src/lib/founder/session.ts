import "server-only";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import { HQ_COOKIE, founderKeyOk, readHqToken } from "./token";

/** The founder password from Vercel, or null if it isn't set (then /hq stays locked for everyone). */
export function founderKey(): string | null {
  const k = process.env.FOUNDER_KEY;
  return founderKeyOk(k) ? k : null;
}

/** True only for a browser that signed in to /hq with the founder password in the last 8 hours. */
export async function isFounder(): Promise<boolean> {
  const k = founderKey();
  if (!k) return false;
  const c = (await cookies()).get(HQ_COOKIE)?.value;
  return readHqToken(c, Date.now(), env().SESSION_SECRET, k);
}
