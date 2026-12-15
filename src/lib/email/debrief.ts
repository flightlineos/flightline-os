import "server-only";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/service";
import { isDemoTenant } from "@/lib/demo/tenant";
import { pushToPerson } from "@/lib/push/send";
import { debriefPush, type Debrief } from "@/lib/training/debrief";
import { renderEmail } from "./layout";
import { sendEmail } from "./send";
import { parentLinkFor } from "@/lib/parents/load";

const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** Sends the student their lesson notes (app notification + email). Replies go to the instructor. Never throws. */
export async function sendDebriefToStudent(locationId: string, d: Debrief, cfiId: string | null): Promise<void> {
  try {
    await pushToPerson(locationId, d.studentId, debriefPush(d));
    if (isDemoTenant(locationId)) return;
    const svc = createServiceClient();
    const ids = [d.studentId, ...(cfiId ? [cfiId] : [])];
    const [{ data: people }, { data: org }] = await Promise.all([
      svc.from("people").select("id, full_name, email, guardian_name, guardian_email, guardian_link_version").eq("ghl_location_id", locationId).in("id", ids),
      svc.from("organizations").select("name, contact_email").eq("tenant_key", locationId).maybeSingle(),
    ]);
    const student = (people ?? []).find((p) => p.id === d.studentId);
    const cfi = cfiId ? (people ?? []).find((p) => p.id === cfiId) : undefined;
    const to = (student?.email as string | null) ?? null;
    const guardianEmail = (student?.guardian_email as string | null) ?? null;
    if (!to && !guardianEmail) return;
    const school = String(org?.name ?? "Your flight school");
    const rows: [string, string][] = [["Lesson", `${fmtDate(d.lessonDate)}${d.tail ? ` · ${d.tail}` : ""}`]];
    if (d.cfiName) rows.push(["Instructor", d.cfiName]);
    if (d.covered.length) rows.push(["Covered", d.covered.join(", ")]);
    if (d.wentWell) rows.push(["Went well", d.wentWell]);
    if (d.workOn) rows.push(["Work on", d.workOn]);
    if (d.nextUp) rows.push(["Next lesson", d.nextUp]);
    const first = String(student?.full_name ?? "").split(" ")[0];
    const { html, text } = renderEmail({
      preheader: d.workOn ? `Work on: ${d.workOn}` : "Your lesson notes",
      heading: "Your lesson notes",
      intro: `${first ? `Hi ${first}, here` : "Here"}'s what you covered${d.cfiName ? ` with ${d.cfiName.split(" ")[0]}` : ""} and what's next.`,
      rows,
      cta: { label: "Open FlightLine", url: `${env().APP_URL.replace(/\/+$/, "")}/#last-lesson` },
      outro: cfi?.email ? "Questions? Reply to this email to reach your instructor." : undefined,
      footer: `${school} · sent by FlightLine`,
    });
    const subject = `Lesson notes: ${fmtDate(d.lessonDate)}${d.cfiName ? ` with ${d.cfiName.split(" ")[0]}` : ""}`;
    const replyTo = (cfi?.email as string | null) ?? (org?.contact_email as string | null) ?? undefined;
    if (to) await sendEmail({ to, subject, html, text, replyTo });
    if (guardianEmail && guardianEmail.toLowerCase() !== to?.toLowerCase()) {
      const copy = renderEmail({
        preheader: d.workOn ? `Work on: ${d.workOn}` : `${first}'s lesson notes`,
        heading: `${first}'s lesson notes`,
        intro: `Here's what ${first} covered${d.cfiName ? ` with ${d.cfiName.split(" ")[0]}` : ""} and what's next.`,
        rows,
        cta: { label: `See ${first}'s training`, url: parentLinkFor(d.studentId, Number(student?.guardian_link_version ?? 1)) },
        outro: cfi?.email ? "Questions? Reply to this email to reach the instructor." : undefined,
        footer: `${school} · sent by FlightLine`,
      });
      await sendEmail({ to: guardianEmail, subject: `${first}: ${subject}`, html: copy.html, text: copy.text, replyTo });
    }
  } catch (e) {
    console.error("[email] debrief failed", e);
  }
}
