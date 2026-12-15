import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { renderEmail } from "./layout";
import { sendEmail } from "./send";

/** The parent's private link to their student's flights, progress and account. Returns false if it wasn't sent. */
export async function sendParentLinkEmail(locationId: string, p: { to: string; guardianName: string | null; studentName: string; url: string }): Promise<boolean> {
  const { data: org } = await createServiceClient().from("organizations").select("name, contact_email").eq("tenant_key", locationId).maybeSingle();
  const school = String(org?.name ?? "Your flight school");
  const first = p.studentName.split(" ")[0];
  const { html, text } = renderEmail({
    preheader: `Follow ${first}'s flight training`,
    heading: `Follow ${first}'s flight training`,
    intro: `${p.guardianName ? `Hi ${p.guardianName.split(" ")[0]}, ${school}` : school} uses FlightLine. With this private link you can see ${first}'s upcoming lessons, notes from each lesson, progress toward their pilot certificate, and their account, and pay it online if the school accepts cards. You'll also get copies of booking confirmations, receipts and lesson notes.`,
    cta: { label: `See ${first}'s training`, url: p.url },
    outro: "Keep this link private: anyone with it can see this page. Bookmark it to come back anytime. If it was forwarded by mistake, ask the school to send a new one.",
    footer: `${school} · sent by FlightLine`,
  });
  const r = await sendEmail({ to: p.to, subject: `${first}'s flight training at ${school}`, html, text, replyTo: (org?.contact_email as string | null) ?? undefined });
  return r.ok || r.skipped === "no_api_key";
}
