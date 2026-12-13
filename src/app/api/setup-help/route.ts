import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isSameOrigin } from "@/lib/auth/origin";
import { isLockedOut, recordFailure } from "@/lib/auth/rate-limit";
import { isDemoTenant } from "@/lib/demo/tenant";
import { renderEmail } from "@/lib/email/layout";
import { sendEmail } from "@/lib/email/send";
import { getOrganizationByTenantKey } from "@/lib/saas/store";
import { readSession } from "@/lib/session";
import { helpFileProblem, safeFileName } from "@/lib/setup/help-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Fields = z.object({
  name: z.string().trim().min(2, "Enter your name").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  school: z.string().trim().min(2, "Enter your school's name").max(120),
  phone: z.string().trim().max(30),
  note: z.string().trim().max(2000),
});

/**
 * "We'll set it up for you": a school (or a prospect) sends its student list, fleet sheet or an export
 * from its old software. The files are emailed to the FlightLine team (FEEDBACK_NOTIFY_EMAIL) and are
 * not stored. Public, so: same-origin only, a honeypot, and a per-visitor limit.
 */
export async function POST(req: NextRequest) {
  const no = (message: string, status = 400) => NextResponse.json({ ok: false, message }, { status });
  if (!isSameOrigin(req)) return no("Request blocked", 403);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const key = `setup-help:${ip}`;
  if (await isLockedOut(key)) return no("You've sent a lot of files in a short time. Try again in 15 minutes, or email support@flightlineos.com.", 429);

  const form = await req.formData().catch(() => null);
  if (!form) return no("Those files are too big to send here. Email them to support@flightlineos.com.", 413);
  if (String(form.get("website") ?? "") !== "") return NextResponse.json({ ok: true }); // bots fill the hidden field
  const f = Fields.safeParse({ name: form.get("name") ?? "", email: form.get("email") ?? "", school: form.get("school") ?? "", phone: form.get("phone") ?? "", note: form.get("note") ?? "" });
  if (!f.success) return no(f.error.issues[0]?.message ?? "Check the form");
  const files = form.getAll("files").filter((x): x is File => x instanceof File && x.size > 0);
  const problem = helpFileProblem(files);
  if (problem) return no(problem);
  await recordFailure(key); // counts sends: 8 per 15 minutes per visitor

  const to = process.env.FEEDBACK_NOTIFY_EMAIL;
  if (!to) return no("This isn't set up yet. Email your files to support@flightlineos.com.", 503);

  // A signed-in school is identified from its session, never from the form.
  const session = await readSession().catch(() => null);
  const org = session && !isDemoTenant(session.locationId) ? await getOrganizationByTenantKey(session.locationId) : null;
  const d = f.data;
  const rows: [string, string][] = [
    ["Name", d.name], ["Email", d.email], ["School", d.school], ...(d.phone ? [["Phone", d.phone] as [string, string]] : []),
    ["FlightLine account", org ? `${org.name} (${org.tenantKey}), sent by ${session!.name ?? "a member"} (${session!.appRole})` : "Not signed in: not a customer yet"],
    ["Files", files.map((x) => `${safeFileName(x.name)} (${Math.ceil(x.size / 1024)} KB)`).join(", ")],
  ];
  const { html, text } = renderEmail({
    preheader: `${d.school} sent files to set up`,
    heading: `Setup request: ${d.school}`,
    intro: d.note ? `"${d.note}"` : "No note.",
    rows,
    outro: org
      ? "To import: run the app locally, sign in as the owner, switch to this school (Clients), then use Import on People and Fleet. Reply to this email to reach them."
      : "Not signed up yet. Reply to this email to reach them.",
    footer: "FlightLine",
  });
  const attachments = await Promise.all(files.map(async (x) => ({ filename: safeFileName(x.name), contentBase64: Buffer.from(await x.arrayBuffer()).toString("base64") })));
  const sent = await sendEmail({ to, subject: `[FlightLine setup] ${d.school}${org ? "" : " (prospect)"}`, html, text, replyTo: d.email, attachments });
  if (!sent.ok) {
    console.error("[setup-help] email failed", sent.error ?? sent.skipped);
    return no("We couldn't send that. Please email your files to support@flightlineos.com.", 502);
  }
  return NextResponse.json({ ok: true });
}
